# Arunika | Panduan uji lokal

Versi ini untuk simulasi satu perusahaan. Gunakan data fiktif. Aplikasi tidak terhubung ke bank dan tidak melakukan pembayaran. Hasil akuntansi dan keamanan perlu ditinjau sebelum penggunaan nyata.

## Membuka aplikasi di Windows

1. Jika memakai ZIP, ekstrak seluruh folder. Klik dua kali **Mulai Arunika.cmd**. Biarkan jendela server terbuka selama penggunaan.
2. Browser akan membuka http://127.0.0.1:8765/ di komputer yang sama. Jika halaman tidak terbuka, lihat alamat pada jendela server dan buka di Chrome atau Edge. Jangan jalankan dua server untuk buku yang sama.
3. Masuk ke mode demo dengan data fiktif. Klik transaksi untuk melihat jurnal, rincian, dan bukti. Ikon mata hanya menyembunyikan nominal saldo pada kartu dan rincian rekening dasbor.
4. Untuk mencoba buku kosong, klik **Mode demo → Buka buku perusahaan**. Tetapkan nama perusahaan dan akun pemilik sendiri. Jangan gunakan kata sandi asli milik layanan lain. Sesi habis setelah 45 menit tanpa permintaan baru atau ketika server dimulai ulang. Untuk keluar pilih **Keluar ke demo**.
5. Untuk menghentikan aplikasi, tekan Ctrl+C di jendela server. Menutup tab saja tidak menghentikan server.

Python 3.13 dan Flask 3.1.3 sudah tersedia di lingkungan pengembangan. Pada komputer Windows lain, bila diperlukan, pasang Python 3.11 atau lebih baru dengan perintah python tersedia di PATH, lalu jalankan perintah berikut dari folder Arunika.

```
python -m pip install -r requirements.txt
python -B app.py --open
```

## Analisis risiko pembayaran

Pilih **Analisis risiko** di bawah Dasbor. Pada buku perusahaan, hanya peran Pemilik yang dapat memanggil modul ini. Analisis memakai posisi hari ini dan seluruh cabang. Membuka modul dari tampilan historis atau satu cabang mengembalikan tampilan ke hari ini dan seluruh cabang.

Untuk mencoba model sekarang, gunakan **Mode demo → Analisis risiko → Coba simulasi ML**. Laboratorium menghitung hasil dari buku fiktif yang terpisah dan tidak pernah dilatih bersama data perusahaan. Tunggu beberapa detik pada pemuatan pertama. Gunakan **Kembali ke data demo** untuk keluar dari laboratorium.

- **Piutang** mengurutkan faktur pelanggan berdasarkan perhatian yang diperlukan. Klik faktur untuk melihat sisa tagihan, tanggal acuan skor dan jumlah hasil terdahulu. Tanggal estimasi memakai median keterlambatan dari maksimal 24 pelunasan tunai yang sebanding. Diperlukan minimal 3 contoh dengan selisih hari yang melebihi umur keterlambatan saat ini. Estimasi dapat terlalu optimistis karena hanya memakai faktur yang sudah lunas.
- **Utang perusahaan** menilai keterlambatan perusahaan membayar masing-masing tagihan pemasok. Penilaian tidak menyimpulkan kepailitan, gagal bayar permanen atau kelayakan kredit. Model utang dan piutang dilatih terpisah di komputer lokal.
- **Simulasi kas** menghitung saldo akhir setiap hari untuk 7, 30 atau 90 hari. Pilih porsi nominal piutang, penundaan penerimaan dan biaya tambahan satu kali. Klik **Hitung ulang**. Besaran persentase di formulir ditentukan oleh pengguna. Aplikasi tidak mengalikan saldo dengan skor keterlambatan. Garis putus-putus memberi skenario tanpa penerimaan. Cek hari pertama saldo negatif dan kekurangan terbesar, meskipun saldo akhir positif.
- Semua utang terjadwal yang diperhitungkan dibayar penuh pada jatuh tempo, termasuk yang telah terlambat pada hari pertama. Piutang menggunakan estimasi lunas atau jatuh tempo mendatang. Piutang jatuh tempo hari ini atau terlambat tanpa estimasi ditahan dari proyeksi. Uang muka, dana dinas, serta kredit retur dikecualikan. Perhitungan ini lebih konservatif untuk piutang terlambat dibandingkan proyeksi sederhana pada menu Laporan. Jadwal di luar buku, stok yang belum dijual, biaya rutin belum tercatat dan pergerakan dalam satu hari tidak diprediksi.
- **Anomali** memakai aturan untuk menyaring arus eksternal dalam 30 hari. Pasangan dengan tanggal, pihak yang terisi, jenis, rekening, dan nilai yang sama ditandai. Nominal juga ditandai jika di atas dua kali median dan di atas median ditambah lima kali simpangan absolut median, dengan sedikitnya 8 pembanding sejenis dalam 90 hari terakhir, maksimal 90 transaksi. Hasilnya perlu diperiksa manual.
- **Evaluasi ML** memperlihatkan hasil masing-masing model. **Simpan hasil** mengarsipkan analisis dasar, versi dan jadwal di tabel terpisah. **Riwayat** menampilkan 12 hasil berbeda terbaru. Simulasi skenario yang diedit tidak disimpan. Laboratorium dan pratinjau tidak dapat menulis arsip.

### Cara membaca persentase

H+30 berarti tepat 30 hari setelah jatuh tempo. Target model adalah saldo faktur masih positif pada akhir hari itu menurut catatan yang tersedia. Pembayaran sebagian yang menyisakan tagihan dihitung sebagai belum lunas. Retur, alokasi dan koreksi ikut memengaruhi saldo. Pada H+30 dan sesudahnya, aplikasi menunjukkan status keterlambatan aktual tanpa persentase. Riwayat menggunakan tanggal buku dan waktu pencatatan atau persetujuan yang paling akhir. Dokumen yang dimasukkan belakangan tidak dianggap sudah diketahui lebih awal. Pembatalan yang mengeluarkan transaksi dari pembukuan dapat mengubah hasil rekonstruksi.

Model regresi logistik menggunakan nominal, termin, sisa relatif, nominal terhadap riwayat, tahap, frekuensi dan proporsi keterlambatan dari hingga 24 hasil sebelumnya. Model utang juga menggunakan rasio kas terhadap tagihan. Sistem mengelompokkan pihak menurut nama yang sama persis sehingga konsistensi nama penting. Model mengevaluasi kondisi saat faktur dicatat, saat jatuh tempo, H+10 dan H+20. Angka memakai tahap terakhir yang dicapai, sehingga pembayaran di antara tahap dapat mengubah saldo lebih dulu daripada probabilitas.

Minimal 180 faktur per model harus sudah melewati akhir H+30 dan sudah dicatat paling lambat pada tanggal jatuh tempo. Sebanyak 30% data terakhir menurut waktu masuk digunakan untuk uji. Data latih yang belum diketahui hasilnya pada awal periode uji dikeluarkan. Perlu minimal 80 faktur latih dan 40 faktur uji dengan minimal 12 dan 6 contoh masing-masing kelas. Setiap tahap membutuhkan 45 contoh latih dan 25 contoh uji dengan paling sedikit 4 contoh per kelas pada uji. Skor Brier harus lebih kecil dari pembanding frekuensi tetap dan galat kalibrasi lima kelompok tidak melebihi 12%. Setiap pihak juga perlu 3 hasil sebelumnya. Tanpa prasyarat itu atau tanpa scikit-learn, aplikasi tetap menampilkan indikator dan menahan persentase.

Status **Prioritas** dipicu oleh keterlambatan minimal 10 hari, skor minimal 60%, atau setidaknya separuh dari minimal 3 tagihan historis pihak tersebut masih bersisa pada H+30. Status **Pantau** mencakup keterlambatan lebih pendek atau skor mulai 30%. Seluruh ambang adalah usulan awal. Hasil latihan fiktif tidak membuktikan kinerja pada data nyata. Jangan menjadikan indikator sebagai dasar tunggal untuk menolak pelanggan, menunda pembayaran atau mengubah batas kredit.

## Latihan 6 transaksi

Buat barang berkode K-01 pada **Data Utama**. Masukkan nominal rupiah dan jumlah unit sebagai bilangan bulat tanpa titik pemisah. Gunakan satu buku uji kosong dan rekening Kas Tunai. Jangan membuat entri tambahan pada Kas & Bank bila transaksi asal sudah menghasilkan mutasi.

1. Pilih **Transaksi baru → Setoran modal** sebesar 100000000.
2. Pilih **Pembelian**. Beli 1000 unit K-01 seharga 50000 per unit. Isi dibayar sekarang 0.
3. Buka **Utang & Piutang**, pilih tagihan pemasok, lalu catat pembayaran 20000000. Koreksi kolom alokasi sebelum memeriksa total.
4. Pilih **Penjualan**. Jual 400 unit dengan harga satuan 80000. Isi diterima sekarang 0.
5. Pilih tagihan pelanggan dan alokasikan penerimaan 15000000.
6. Catat **Biaya operasional** 2000000. Periksa **Laporan** dan **Jurnal Umum**.

Hasil yang diharapkan adalah kas Rp93 juta, persediaan 600 unit senilai Rp30 juta, piutang Rp17 juta, utang Rp30 juta, laba Rp10 juta dan neraca Rp140 juta pada masing-masing sisi.

## Cara kerja dokumen

- Transaksi **Pembelian** dan **Penjualan** langsung mengakui barang dan faktur. Untuk alur pembelian bertahap, pilih **Pesanan pembelian**, lalu **Penerimaan barang** dan **Faktur penerimaan**. Jangan masukkan pembelian cepat lagi untuk pesanan yang sama.
- Jika pemilik melunasi faktur pemasok, pilih **Pemilik bayar pemasok**. Saat mengganti dana pribadi, gunakan **Bayar utang** dengan memilih pemilik. **Talangan biaya pemilik** hanya untuk biaya baru.
- Uang berlebih perlu konfirmasi. Pakai sisa uang muka untuk faktur pihak yang sama. Jika keliru memilih faktur usaha, buka dokumen pembayaran dan pilih **Koreksi alokasi**. Kas tidak berubah.
- Pembatalan hanya untuk kesalahan input pada periode terbuka. Aplikasi menghitung ulang saldo tanpa dokumen yang dibatalkan dan tetap menyimpan catatan asal di Persetujuan. Pembatalan ditolak bila menyebabkan saldo tidak sah atau mengubah biaya historis lain. Gunakan retur untuk pengembalian barang nyata. Penguncian tanggal tidak dapat dibuka dari antarmuka.
- **Kas & Bank → Rekonsiliasi** menerima CSV sederhana berurutan tanggal YYYY-MM-DD, referensi unik, nominal bertanda. Setoran positif dan pembayaran negatif. Gunakan pemisah koma atau titik koma tanpa tanda kutip. Periksa pasangan tanggal dan nominal secara manual. Satu mutasi cocok dengan satu baris rekening. Contoh data uji mengikuti.

```
tanggal,referensi,nominal
2026-12-16,SET-001,100000000
2026-12-16,BYR-001,-20000000
```

- **Data Utama → Cabang** menambah lokasi. Klik nama perusahaan untuk filter. Setiap lokasi memiliki satu posisi stok per barang. Transfer stok saat ini mencatat penerimaan penuh pada saat yang sama. Harga pokok menggunakan rata-rata bergerak seluruh perusahaan.
- Periode dasbor memfilter transaksi dan arus kas. Saldo memakai semua pembukuan hingga tanggal akhir. Filter cabang memengaruhi arus dan aktivitas, sementara saldo rekening dan neraca mencakup seluruh perusahaan. Anggaran memakai satu pagu beban bulanan. Proyeksi hanya memakai tagihan terbuka selain uang muka dan dana dinas.
- Ekspor CSV tersedia untuk transaksi dan jurnal. Menu Laporan dapat dicetak atau disimpan sebagai PDF melalui browser.

## Pengguna dan batas perlindungan

Pemilik membuat akun melalui Pengaturan dan dapat membukukan langsung. Staf mengajukan transaksi untuk persetujuan pemilik dan dapat menambah pihak serta barang. Pembaca melihat data dan tidak boleh membukukan. Semua akun perusahaan dapat melihat informasi keuangan seluruh cabang, termasuk data pemilik, bukti dan ekspor transaksi. Filter cabang bukan pembatasan akses. Gunakan akun uji yang dipercaya.

Aktifkan autentikasi dua faktor opsional di Pengaturan. Simpan kunci TOTP secara privat. Tidak tersedia pemulihan kata sandi atau 2FA mandiri. Kode yang baru digunakan tidak dapat dipakai dua kali.

Berkas SQLite, lampiran, cadangan, dan kunci TOTP di dalam basis data belum dienkripsi. Kata sandi disimpan sebagai hash. Jangan taruh folder data di lokasi publik atau bagikan berkasnya. Aplikasi memakai server lokal dan tidak dirancang untuk internet, LAN, ataupun akses jarak jauh.

## Cadangan dan pemulihan uji

Data standar tersimpan di folder **Documents/Codex/ArunikaData** di profil Windows, terpisah dari program. Berkas **demo.db** memuat simulasi dan **company.db** memuat buku pengguna. Sebelum perubahan bisnis pertama hari itu, sistem membuat **awal-YYYY-MM-DD.db**. Salinan lokal ini tidak melindungi dari kehilangan perangkat. Pemilik dapat mengunduh cadangan terbaru di Pengaturan. Berkas cadangan berisi seluruh akun, bukti dan data.

Untuk mencoba pemulihan tanpa mengganti buku saat ini, buat folder uji kosong dan salin cadangan perusahaan ke sana sebagai company.db. Hentikan server, lalu buka PowerShell dari folder aplikasi dan jalankan perintah berikut dengan lokasi folder uji yang benar.

```powershell
$env:ARUNIKA_HOME = 'C:\Lokasi\FolderUji'
python -B app.py --open
```

Periksa saldo, jumlah dokumen, bukti dan log. Tutup jendela PowerShell uji saat selesai. Saat membuka peluncur biasa dari Explorer, aplikasi kembali ke lokasi standar.

## Cakupan dan pengujian

Jalankan **python -B -m unittest discover -v** untuk 41 uji otomatis, termasuk 17 uji risiko. Uji memakai basis data sementara dan data buatan, terpisah dari buku pengguna. Instal seluruh dependensi dari requirements.txt untuk menjalankan pengujian model. Hasilnya tidak menggantikan penerimaan pengguna, audit keamanan, atau pemeriksaan akuntan.

Fitur lanjutan yang belum lengkap meliputi persetujuan berjenjang menurut nominal, izin per cabang dan per kolom, jurnal pembalik formal, periode yang dapat dibuka dengan otorisasi, pesanan dan reservasi penjualan, barang transit, retur terhadap penerimaan bertahap, perhitungan pajak, jadwal amortisasi otomatis, valuta asing, stok pecahan dan laporan arus kas terklasifikasi. Database memakai catatan dokumen dan jurnal JSON di SQLite yang dihitung ulang saat membaca saldo. Uji performa diperlukan untuk volume besar.

Ikon memakai Lucide. Lisensi disertakan dalam LUCIDE-LICENSE.txt.
