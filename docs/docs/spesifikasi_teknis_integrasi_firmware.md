# Spesifikasi Teknis & Integrasi Firmware Aktual (PR #132)

Dokumen ini berisi detail teknis perangkat keras (*hardware*), peta pin (*pinout*), struktur protokol komunikasi radio, serta pola indikator status yang diimplementasikan pada firmware aktual **Unit Utama** dan **Unit Sirine** sebagai acuan sinkronisasi dengan repositori utama (**PR #132**).

---

## 1. Spesifikasi Perangkat Keras (*Hardware*) & *Pinout*

### A. Unit Utama (`firmware/main_device`)
* **Mikrokontroler / Board:** ESP32-C3 SuperMini (`ESP32C3 Dev Module` / `esp32-c3-devkitm-1`, USB CDC On Boot aktif, memori Flash 4 MB).
* **Peta Pin (*Pin Mapping*):**

| Komponen | Konstanta Pin | GPIO ESP32-C3 | Keterangan & Logika |
|---|---|---|---|
| **LED Hijau** | `PIN_LED_GREEN` | `GPIO 0` | *Active HIGH* |
| **LED Kuning** | `PIN_LED_YELLOW` | `GPIO 1` | *Active HIGH* |
| **LED Merah** | `PIN_LED_RED` | `GPIO 3` | *Active HIGH* |
| **Buzzer** | `PIN_BUZZER` | `GPIO 5` | Buzzer Aktif (*Active HIGH*, dikendalikan langsung via sinyal digital) |
| **Push Button** | `PIN_BUTTON` | `GPIO 4` | `INPUT_PULLUP` internal, terhubung ke `GND` (*Active LOW*, *hardware interrupt* `CHANGE`) |
| **nRF24L01 CE** | `NRF_CE` | `GPIO 9` | Modul nRF24L01(+PA+LNA) via adapter AMS1117 (VCC 5V) |
| **nRF24L01 CSN** | `NRF_CSN` | `GPIO 8` | Chip Select SPI |
| **nRF24L01 SCK** | `NRF_SCK` | `GPIO 6` | SPI Clock |
| **nRF24L01 MISO** | `NRF_MISO` | `GPIO 7` | SPI MISO |
| **nRF24L01 MOSI** | `NRF_MOSI` | `GPIO 10` | SPI MOSI |
| **nRF24L01 IRQ** | - | Tidak digunakan | Dibiarkan kosong (*polling* via `radio.available()`) |

### B. Unit Sirine / Device 2 (`firmware/siren_device`)
* **Mikrokontroler / Board:** ESP32-C3 SuperMini (`ESP32C3 Dev Module` / `esp32-c3-devkitm-1`, USB CDC On Boot aktif, memori Flash 4 MB).
* **LED, Buzzer, & Tombol Fisik:** Tidak terpasang pada Unit Sirine (pengujian lokal dilakukan via perintah Serial Monitor: `1`, `2`, `s`, `i`).
* **Peta Pin (*Pin Mapping*):**

| Komponen | Pin / Jalur | GPIO ESP32-C3 | Keterangan & Logika |
|---|---|---|---|
| **nRF24L01 CE** | `NRF_CE` | `GPIO 4` | Modul nRF24L01(+PA+LNA) via adapter AMS1117 (VCC 5V) |
| **nRF24L01 CSN** | `NRF_CSN` | `GPIO 3` | Chip Select SPI |
| **nRF24L01 SCK** | `NRF_SCK` | `GPIO 6` | SPI Clock |
| **nRF24L01 MISO** | `NRF_MISO` | `GPIO 7` | SPI MISO |
| **nRF24L01 MOSI** | `NRF_MOSI` | `GPIO 10` | SPI MOSI |
| **nRF24L01 IRQ** | - | Tidak digunakan | Dibiarkan kosong |
| **DFPlayer RX** | Pin 2 DFPlayer | `GPIO 21` | UART1 TX ESP32-C3 (langsung, DFPlayer VCC 3.3V) |
| **DFPlayer TX** | Pin 3 DFPlayer | `GPIO 20` | UART1 RX ESP32-C3 |
| **DFPlayer BUSY** | Pin 16 DFPlayer | `GPIO 5` | `INPUT_PULLUP` (*Active LOW* = audio sedang berbunyi) |
| **Audio Out** | Pin 5 (`DAC_L`) & Pin 10 (`GND`) | - | Terhubung ke `IN+` dan `IN-` amplifier TOA |

---

## 2. Sumber Kode *Firmware* Aktual & Cakupan Fitur

* **Lokasi Kode Sumber di Repositori:**
  * **Unit Utama:** `firmware/main_device/src/main.cpp` dan `firmware/main_device/include/config.h` (hasil migrasi dari `sigap_perangkat_utama.ino`).
  * **Unit Sirine:** `firmware/siren_device/src/main.cpp` dan `firmware/siren_device/include/config.h` (hasil migrasi dari `sigap_perangkat_sirine_jarak_jauh.ino`).
* **Tambahan Fitur Dibandingkan Kerangka Awal PR #132:**
  * Implementasi penuh kontrol **LED 3 warna** dan **buzzer aktif** sesuai level peringatan (`GREEN`, `YELLOW`, `ORANGE`, `RED`, `UNKNOWN`).
  * Pembacaan **tombol fisik berbasis *hardware interrupt*** (`IRAM_ATTR` dengan *debounce* `50 ms` dan *lockout* `300 ms`) sehingga penekanan tombol tidak terlewat saat ESP32 melakukan *request* HTTP/HTTPS.
  * Komunikasi radio 2 arah nRF24L01 dengan *retry* otomatis, deduplikasi nomor urut (`seq`), serta pemulihan otomatis (*auto-reinit*) chip nRF24L01 setiap `5 detik` jika ter-reset akibat fluktuasi tegangan.
  * Pelaporan status kesehatan Unit Sirine dan hasil trigger terakhir ke backend melalui endpoint `/heartbeat` (`device2Online`, `device2ErrorCode`, `lastTriggerCommand`, `lastTriggerResult`, `radioReinitCount`).
  * Dukungan *fallback* inisialisasi **DFPlayer Mini** (mode ACK dan tanpa ACK untuk modul klon MH2024K) serta verifikasi pemutaran audio nyata menggunakan pin `BUSY` dan penyimpanan microSD FAT32 (`/01/001.mp3` durasi `10 detik` untuk `ORANGE`, `/01/002.mp3` durasi `20 detik` untuk `RED`).

---

## 3. Spesifikasi Protokol Komunikasi Radio (nRF24)

* **Parameter Fisik & Link Radio (Identik di Unit Utama dan Unit Sirine):**
  * **Kanal:** `90` (`RADIO_CHANNEL = 90`)
  * **Data Rate:** `250 kbps` (`RF24_250KBPS`)
  * **Daya Pancar (*PA Level*):** `RF24_PA_HIGH`
  * **CRC:** 16-bit (`RF24_CRC_16`)
  * **Alamat Pipe:** Unit Utama menulis ke `"PIPE1"` dan membaca dari `"PIPE2"`; Unit Sirine menulis ke `"PIPE2"` dan membaca dari `"PIPE1"`.
* **Konfigurasi *Auto-ACK*:**
  * Fitur *hardware Auto-ACK* **dinonaktifkan (`radio.setAutoAck(false)`)** pada kedua perangkat.
  * Keandalan pengiriman ditangani melalui **mekanisme *ACK* manual di level aplikasi** menggunakan nomor sekuens acak awal (`esp_random()`) yang terus bertambah (`seq`), pengiriman berulang (*multi-copy* / *retry*), dan penyaringan duplikat di sisi penerima.
* **Struktur Paket Data (`RadioMessage` — *Packed Struct*, Total 19 Byte):**
  ```cpp
  typedef struct __attribute__((packed)) RadioMessage {
    char command[16];   // 16 byte: nama perintah (null-terminated)
    uint8_t errorCode;  // 1 byte: kode status / hasil eksekusi
    uint16_t seq;       // 2 byte: nomor urut paket untuk deduplikasi & pencocokan ACK
  } RadioMessage;
  ```
* **Format Paket Perintah (Unit Utama $\rightarrow$ Unit Sirine):**
  * `command`: `"TRIGGER_ORANGE"` (saat level `ORANGE`) atau `"TRIGGER_RED"` (saat level `RED`).
  * `errorCode`: `0`.
  * `seq`: nomor urut unik tiap kali tombol ditekan (`++triggerSeq`).
  * **Mekanisme Pengiriman:** Dikirim `5` kopi di awal, lalu dikirim ulang `1` kopi setiap `50 ms` (`TRIGGER_RESEND_MS`) sampai menerima `ACK_PLAY` dengan `seq` yang sama atau batas waktu `4.000 ms` (`ACK_TIMEOUT_MS`) tercapai.
* **Format Balasan & Heartbeat (Unit Sirine $\rightarrow$ Unit Utama):**
  * **Balasan Eksekusi (`ACK_PLAY`):**
    * `command`: `"ACK_PLAY"`
    * `seq`: menyalin `seq` dari perintah trigger yang diterima (jika Sirine menerima `seq` yang sama dalam jendela `10.000 ms`, audio tidak diputar ulang dan Sirine hanya mengirim ulang `ACK_PLAY` sebanyak `2` kopi).
    * `errorCode`: `0` = sirine benar-benar berbunyi (`BUSY == LOW`), `1` = DFPlayer belum siap (`DFPLAYER_ERROR`), `2` = perintah terkirim tetapi pin `BUSY` tetap `HIGH` (`NOT_PLAYING`). Dikirim sebanyak `5` kopi.
  * **Heartbeat Berkala (`HEARTBEAT`):**
    * `command`: `"HEARTBEAT"`, dikirim setiap `30.000 ms` sebanyak `5` kopi dengan `seq` yang sama.
    * `errorCode`: `0` = DFPlayer siap, `1` = DFPlayer gagal diinisialisasi.

---

## 4. Indikator Status & Pola Tampilan (*UI/UX Pattern*)

* **Pola Indikator Normal (Saat Server Backend Terhubung):**

| Status / Level Sistem | Pola LED Unit Utama | Pola Buzzer Unit Utama | Perilaku Tombol Trigger |
|---|---|---|---|
| `GREEN` atau `YELLOW` | LED Hijau menyala terus (`HIGH`) | Mati (`LOW`) | Diabaikan (sirine tidak dipicu) |
| `ORANGE` | LED Kuning menyala terus (`HIGH`) | Berkedip (*beep*) interval `200 ms` | Aktif (mengirim `TRIGGER_ORANGE`) |
| `RED` | LED Merah menyala terus (`HIGH`) | Berbunyi terus-menerus (`HIGH`) | Aktif (mengirim `TRIGGER_RED`) |
| `UNKNOWN` / Belum ada data | Semua LED padam | Mati (`LOW`) | Diabaikan |

* **Pola Indikator Setup & Error:**
  * **Mode Konfigurasi Wi-Fi (*Captive Portal*):** LED Kuning dan LED Merah menyala bersamaan (`HIGH`).
  * **Trigger Sirine Gagal (`NO_ACK`, `SEND_FAILED`, `DFPLAYER_ERROR`, atau `NOT_PLAYING`):** Ketiga LED (Hijau, Kuning, Merah) **berkedip bersamaan sebanyak 5 kali** (`150 ms` nyala, `150 ms` mati), lalu kembali menampilkan indikator level peringatan saat ini.
* **Penanganan Koneksi Putus (*Connection Loss*):**
  * **Putus Koneksi Wi-Fi / Server Backend:**
    * Jika Unit Utama tidak menerima respons level valid selama `20.000 ms` (`SERVER_TIMEOUT_MS`) atau *polling* gagal 3 kali berturut-turut, perangkat masuk ke status *offline*: **seluruh LED dan buzzer dimatikan** agar petugas tidak melihat status yang sudah kedaluwarsa.
    * **Tombol fisik dan komunikasi radio ke Sirine tetap beroperasi penuh** menggunakan `currentLevel` terakhir yang tersimpan di memori (sehingga sirine tetap dapat dibunyikan dalam kondisi darurat meski jaringan internet/server terputus).
    * Penyambungan ulang Wi-Fi dilakukan secara *non-blocking* setiap `30.000 ms` dan registrasi ulang setiap `10.000 ms`.
  * **Putus Koneksi Radio antara Unit Utama & Unit Sirine:**
    * **Saat *standby* (*Heartbeat timeout*):** Jika Unit Utama tidak menerima paket apa pun (`HEARTBEAT` maupun `ACK_PLAY`) dari Unit Sirine selama `70.000 ms` (`DEVICE2_TIMEOUT_MS`, lebih dari 2 kali interval heartbeat 30 detik), flag `device2Online` otomatis berubah menjadi `false` dan dilaporkan ke backend pada siklus `/heartbeat` berikutnya.
    * **Saat tombol trigger ditekan:** Jika dalam `4.000 ms` (`ACK_TIMEOUT_MS`) tidak ada balasan `ACK_PLAY` dari Sirine, Unit Utama menandai `lastTriggerResult = "NO_ACK"`, memicu **kedipan semua LED 5 kali** sebagai umpan balik visual langsung bagi petugas, serta langsung mengirim laporan status ke backend (`reportNow = true`).