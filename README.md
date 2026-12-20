# Arunika

Aplikasi lokal untuk simulasi kas, persediaan, utang, piutang, jurnal dan analisis risiko pembayaran. Arunika menggunakan Python, Flask, SQLite dan scikit-learn.

> **Sedang diperbaiki**
>
> Saya sedang merapikan repositori ini dan memperbarui dokumentasinya. Beberapa bagian aplikasi masih saya tinjau, jadi fitur dan petunjuk penggunaan dapat berubah.

## Menjalankan di Windows

Gunakan Python 3.11 atau lebih baru. Buka terminal di folder yang memuat `app.py` dan jalankan perintah berikut.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -B app.py --open
```

Buka [Arunika lokal](http://127.0.0.1:8765/) selama server aktif. Untuk mencoba data fiktif, pilih **Analisis risiko → Coba simulasi ML**. Tekan Ctrl+C di terminal untuk berhenti.

## Pengujian

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -v
```

## Privasi

Gunakan data simulasi. Basis data dan cadangan lokal belum terenkripsi. Simpan data perusahaan di luar repositori dan periksa daftar berkas sebelum setiap unggahan. Jangan mengunggah kredensial, bukti transaksi, atau cadangan. Versi ini belum ditujukan untuk server publik.

Lihat [panduan penggunaan](PANDUAN.md) untuk batasan, cara kerja model, dan skenario pengujian. Ikon mengikuti [lisensi Lucide](LUCIDE-LICENSE.txt).
