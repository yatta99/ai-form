(function() {
  if (window.__aiFormFillerLoaded) return;
  window.__aiFormFillerLoaded = true;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let isStopped = false;

  // Ubah sendLog agar aman jika popup tertutup
  function sendLog(text) {
    chrome.runtime.sendMessage({ action: 'log', text }).catch(() => {});
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'startFilling') {
      isStopped = false;
      startProcess(msg.apiKey, msg.useProMode);
    }
    if (msg.action === 'stopFilling') {
      isStopped = true;
      sendLog('Proses dihentikan oleh pengguna.');
      chrome.runtime.sendMessage({ action: 'done' }).catch(() => {});
    }
  });

  async function startProcess(apiKey, useProMode) {
    try {
      sendLog('Mencari pertanyaan & gambar...');
      const questions = await waitForQuestions();
      
      if (isStopped) return;
      if (questions.length === 0) throw new Error('Tidak ada pertanyaan ditemukan.');

      sendLog(`Ditemukan ${questions.length} pertanyaan. Menghubungi AI...`);
sendLog(`Mohon tunggu, AI sedang menganalisis soal & gambar (bisa memakan waktu 10-30 detik)...`);
      
      const response = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          action: 'askGemini',
          apiKey: apiKey,
          useProMode: useProMode,
          questions: questions.map(q => ({ 
            index: q.index, title: q.title, type: q.type, options: q.options, imageUrl: q.imageUrl
          }))
        }, resolve);
      });

      if (isStopped) return;
      if (!response) throw new Error('Gagal terhubung ke background.');
      if (!response.success) throw new Error(response.error);

      sendLog('Mengisi jawaban...');
      await fillAnswers(questions, response.data);
      
      if (isStopped) return;
      await sleep(500);

      const nextBtn = findNextButton();
      if (nextBtn) {
        sendLog('Pindah ke halaman berikutnya...');
        sessionStorage.setItem('__ai_form_active', 'true');
        nextBtn.click();
      } else {
        sendLog('Selesai! Silakan cek form.');
        chrome.runtime.sendMessage({ action: 'done' }).catch(() => {});
        sessionStorage.removeItem('__ai_form_active');
      }
    } catch (err) {
      if (!isStopped) sendLog('ERROR: ' + err.message);
      chrome.runtime.sendMessage({ action: 'done' }).catch(() => {});
    }
  }

  async function waitForQuestions(timeoutMs = 6000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const items = document.querySelectorAll('div[role="listitem"]');
      if (items.length > 0) return extractQuestions(items);
      await sleep(300);
    }
    return [];
  }

  function extractQuestions(items) {
    const out = [];
    items.forEach(item => {
      if (item.offsetParent === null) return;
      const heading = item.querySelector('[role="heading"]') || item.querySelector('.M7eMe');
      const title = heading ? heading.textContent.trim() : '';
      if (!title) return;

      const q = { index: out.length, title, type: null, options: [], element: item, imageUrl: null };
      const imgEl = item.querySelector('img');
      if (imgEl && imgEl.src) q.imageUrl = imgEl.src;

      if (item.querySelector('textarea')) q.type = 'paragraph';
      else if (item.querySelector('input[type="date"]')) q.type = 'date';
      else if (item.querySelector('input[type="time"]')) q.type = 'time';
      else {
        const radios = item.querySelectorAll('div[role="radio"]');
        const checks = item.querySelectorAll('div[role="checkbox"]');
        if (radios.length) {
          const opts = [...radios].map(getLabel).filter(Boolean);
          q.type = opts.length && opts.every(o => /^\d+$/.test(o)) ? 'scale' : 'radio';
          q.options = opts;
        } else if (checks.length) {
          q.type = 'checkbox';
          q.options = [...checks].map(getLabel).filter(Boolean);
        } else if (item.querySelector('div[role="listbox"]')) q.type = 'dropdown';
        else if (item.querySelector('input[type="text"]')) q.type = 'text';
      }
      if (q.type) out.push(q);
    });
    return out;
  }

  function getLabel(el) {
    return (el.getAttribute('data-value') || el.getAttribute('aria-label') || el.textContent || '').trim();
  }

  async function fillAnswers(questions, answers) {
    const answerMap = new Map((answers || []).map(a => [a.index, a]));
    for (const q of questions) {
      if (isStopped) return;
      const ans = answerMap.get(q.index);
      if (!ans) continue;

      try {
        if (['text', 'paragraph', 'date', 'time'].includes(q.type)) {
          const el = q.element.querySelector('textarea, input[type="text"], input[type="date"], input[type="time"]');
          if (el && ans.text) {
            el.focus();
            const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ans.text);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.blur();
            await sleep(100);
          }
        } else if (['radio', 'checkbox', 'scale'].includes(q.type)) {
          const sel = q.type === 'checkbox' ? 'div[role="checkbox"]' : 'div[role="radio"]';
          const items = q.element.querySelectorAll(sel);
          let choicesToClick = Array.isArray(ans.choices) ? ans.choices : ans.text ? [ans.text] : [];
          if (q.type === 'scale' && ans.text) choicesToClick = [String(ans.text)];

          for (const choice of choicesToClick) {
            for (const el of items) {
              if (getLabel(el) === choice) {
                el.click();
                await sleep(150);
                break;
              }
            }
          }
        } else if (q.type === 'dropdown') {
          const listbox = q.element.querySelector('div[role="listbox"]');
          if (listbox && ans.text) {
            listbox.click();
            await sleep(400);
            const options = document.querySelectorAll('div[role="option"]');
            for (const opt of options) {
              if (getLabel(opt) === ans.text) {
                opt.click();
                await sleep(200);
                break;
              }
            }
          }
        }
      } catch (e) { sendLog(`Gagal isi Q${q.index}`); }
    }
  }

  function findNextButton() {
    const buttons = document.querySelectorAll('div[role="button"]');
    for (const btn of buttons) {
      if (btn.offsetParent === null) continue;
      const text = btn.textContent.trim().toLowerCase();
      if (text === 'berikutnya' || text === 'next' || text === 'lanjut') return btn;
    }
    return null;
  }

  window.addEventListener('load', () => {
    setTimeout(() => {
      if (sessionStorage.getItem('__ai_form_active') === 'true') {
        sessionStorage.removeItem('__ai_form_active');
        chrome.storage.local.get(['geminiKey', 'useProMode']).then(res => {
          if (res.geminiKey) startProcess(res.geminiKey, res.useProMode || false);
        });
      }
    }, 1000);
  });
})();