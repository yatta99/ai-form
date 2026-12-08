const pageMain = document.getElementById('pageMain');
const pageSettings = document.getElementById('pageSettings');
const logArea = document.getElementById('logArea');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');

// --- NAVIGASI ---
document.getElementById('goSettings').addEventListener('click', () => {
  pageMain.classList.remove('active');
  pageSettings.classList.add('active');
});

document.getElementById('goMain').addEventListener('click', () => {
  pageSettings.classList.remove('active');
  pageMain.classList.add('active');
});

// --- LOAD & SAVE API KEY ---
chrome.storage.local.get(['geminiKey']).then(res => {
  if (res.geminiKey) document.getElementById('apiKey').value = res.geminiKey;
});

document.getElementById('saveSettings').addEventListener('click', async () => {
  const key = document.getElementById('apiKey').value.trim();
  await chrome.storage.local.set({ geminiKey: key });
  alert('API Key berhasil disimpan!');
  document.getElementById('goMain').click();
});

// --- LOGGING ---
function appendLog(msg) {
  const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
  logArea.value += `[${time}] ${msg}\n`;
  logArea.scrollTop = logArea.scrollHeight;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'log') appendLog(msg.text);
  if (msg.action === 'done') {
    startBtn.disabled = false;
    stopBtn.disabled = true;
    startBtn.textContent = 'Mulai';
  }
});

// --- KONTROL START / STOP ---
startBtn.addEventListener('click', async () => {
  const { geminiKey } = await chrome.storage.local.get(['geminiKey']);
  if (!geminiKey) {
    alert('Harap isi API Key di menu Setelan terlebih dahulu!');
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab.url || !tab.url.includes('docs.google.com/forms')) {
    return appendLog('ERROR: Buka halaman Google Form dulu!');
  }

  startBtn.disabled = true;
  stopBtn.disabled = false;
  logArea.value = ''; 
  appendLog('Memulai proses...');
  
  chrome.tabs.sendMessage(tab.id, { action: 'startFilling', apiKey: geminiKey });
});

stopBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    chrome.tabs.sendMessage(tab.id, { action: 'stopFilling' });
    appendLog('Menghentikan paksa...');
    stopBtn.disabled = true;
  }
});

// --- SALIN LOG ---
document.getElementById('copyLogBtn').addEventListener('click', async () => {
  if (!logArea.value) return;
  try {
    await navigator.clipboard.writeText(logArea.value);
    const btn = document.getElementById('copyLogBtn');
    btn.textContent = 'Tersalin!';
    setTimeout(() => btn.textContent = 'Salin Log', 2000);
  } catch (err) {
    alert('Gagal menyalin.');
  }
});