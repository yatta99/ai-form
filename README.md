# AI Form Filler (Open Source)

Ekstensi browser minimalis untuk mengisi Google Forms secara otomatis menggunakan AI (Gemini API). Dibuat dengan tema hitam-putih yang bersih, tanpa emoji, dan bisa dihentikan kapan saja.

## Fitur
- Mendukung berbagai tipe pertanyaan: Isian Singkat, Paragraf, Pilihan Ganda, Checkbox, Dropdown, Tanggal, Waktu, dan Linear Scale.
- Bisa mendeteksi form multi-halaman dan lanjut otomatis.
- Menggunakan API Key pribadi (disimpan secara lokal, tidak dikirim ke server pihak ketiga).
- Tombol Start & Stop (bisa dihentikan di tengah proses).
- Log sistem transparan yang bisa disalin.
- Sistem Auto-Retry jika server Gemini sedang sibuk.

## Cara Install (Manual)
1. Download atau clone repository ini.
2. Buka `chrome://extensions` di browser (Chrome/Edge/Brave/Kiwi).
3. Aktifkan **Developer mode**.
4. Klik **Load unpacked** dan pilih folder `extension`.
5. Dapatkan API Key gratis di [Google AI Studio](https://aistudio.google.com/apikey).
6. Buka Google Forms, klik ikon ekstensi, masuk ke Setelan, masukkan API Key, lalu klik Mulai.

## Lisensi
Proyek ini menggunakan lisensi MIT. Silakan gunakan, modifikasi, dan distribusikan secara bebas.