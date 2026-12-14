// ================= 1. KREDENSIAL BLYNK (WAJIB PALING ATAS) =================
// Salin 3 baris ini dari tab "Device Info" di dashboard web Blynk.cloud Anda:
#define BLYNK_TEMPLATE_ID   "TMPL6xxxxxxxx"
#define BLYNK_TEMPLATE_NAME "Smart Classroom"
#define BLYNK_AUTH_TOKEN    "ISI_TOKEN_BLYNK_ANDA_DI_SINI"

#define BLYNK_PRINT Serial

#include <WiFi.h>
#include <WiFiClient.h>
#include <BlynkSimpleEsp32.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// ================= 2. KONFIGURASI WIFI =================
char ssid[] = "NAMA_WIFI_ATAU_HOTSPOT_ANDA";
char pass[] = "PASSWORD_WIFI_ANDA";

// ================= 3. PIN RANGKAIAN =================
#define PIN_LDR         34   // Kabel Hijau dari AO Modul LDR
#define PIN_SDA         21   // Kabel Ungu dari SDA LCD
#define PIN_SCL         22   // Kabel Oranye dari SCL LCD

#define PIN_LED_MERAH   25   // Kabel Ungu (Kaki Panjang LED Merah)
#define PIN_LED_KUNING  27   // Kabel Hijau (Kaki Panjang LED Kuning)

// ================= 4. BATAS NILAI ADC (0 - 4095) =================
// Semakin KECIL nilai ADC = Semakin TERANG
// Semakin BESAR nilai ADC = Semakin GELAP
#define BATAS_TERANG    2000 // ADC di bawah 2000 (misal 200) = TERANG (Semua LED Mati)
#define BATAS_GELAP     3500 // ADC 2000 s/d 3500             = REDUP  (Hanya LED Kuning Nyala)
                             // ADC di atas 3500              = GELAP  (LED Kuning & Merah Nyala)

LiquidCrystal_I2C* lcd = nullptr;
BlynkTimer timer;

// Fungsi mengatur LED Kuning dan LED Merah secara terpisah
void setLampu(bool nyalaKuning, bool nyalaMerah) {
  digitalWrite(PIN_LED_KUNING, nyalaKuning ? HIGH : LOW);
  digitalWrite(PIN_LED_MERAH,  nyalaMerah  ? HIGH : LOW);
}

// Fungsi merata-rata 30x pembacaan sensor agar angka ADC STABIL
int bacaLDRStabil() {
  long total = 0;
  for (int i = 0; i < 30; i++) {
    total += analogRead(PIN_LDR);
    delay(2);
  }
  return total / 30;
}

// ================= FUNGSI UTAMA SETIAP 3 DETIK =================
void bacaSensorDanKirimBlynk() {
  // 1. Baca nilai sensor LDR yang sudah stabil (0 - 4095)
  int nilaiLDR = bacaLDRStabil();

  // 2. Hitung Persentase Intensitas Cahaya (0.0% - 100.0%)
  // Saat ADC = 0 (Sangat Terang) -> 100%, Saat ADC = 4095 (Gelap Total) -> 0%
  double intensitasCahaya = ((4095.0 - nilaiLDR) / 4095.0) * 100.0;

  String kondisi;
  String baris2LCD;
  String kalimatMonitor;
  bool kuningON = false;
  bool merahON  = false;

  // KONDISI 1: TERANG (ADC < 2000) -> Semua Lampu OFF
  if (nilaiLDR < BATAS_TERANG) {
    kondisi        = "TERANG";
    baris2LCD      = "LED: SEMUA OFF  ";
    kalimatMonitor = "Kondisi: TERANG -> LED Kuning: OFF | LED Merah: OFF";
    kuningON = false;
    merahON  = false;
  }
  // KONDISI 2: REDUP (ADC 2000 s/d 3500) -> HANYA LED KUNING yang ON
  else if (nilaiLDR <= BATAS_GELAP) {
    kondisi        = "REDUP";
    baris2LCD      = "LED: KUNING ON  ";
    kalimatMonitor = "Kondisi: REDUP  -> LED Kuning: ON  | LED Merah: OFF";
    kuningON = true;
    merahON  = false;
  }
  // KONDISI 3: GELAP (ADC > 3500 s/d 4095) -> LED KUNING & MERAH ON Semua
  else {
    kondisi        = "GELAP";
    baris2LCD      = "LED:KUNING+MERAH";
    kalimatMonitor = "Kondisi: GELAP  -> LED Kuning: ON  | LED Merah: ON";
    kuningON = true;
    merahON  = true;
  }

  // Nyalakan lampu fisik sesuai kondisi di atas
  setLampu(kuningON, merahON);

  // Tampilkan ke Serial Monitor
  Serial.print("Nilai ADC: ");
  Serial.print(nilaiLDR);
  Serial.print(" (");
  Serial.print(intensitasCahaya, 1);
  Serial.print("%) | ");
  Serial.println(kalimatMonitor);

  // Tampilkan ke Layar LCD 16x2
  lcd->setCursor(0, 0);
  lcd->print("ADC:");
  lcd->print(nilaiLDR);
  lcd->print(" ");
  lcd->print(kondisi);
  lcd->print("    ");

  lcd->setCursor(0, 1);
  lcd->print(baris2LCD);

  // ================= KIRIM DATA KE DATASTREAM BLYNK =================
  if (Blynk.connected()) {
    Blynk.virtualWrite(V0, nilaiLDR);             // V0: Nilai ADC LDR (Integer 0-4095)
    Blynk.virtualWrite(V1, intensitasCahaya);     // V1: Intensitas Cahaya (Double 0-100%)
    Blynk.virtualWrite(V2, kondisi);              // V2: Kondisi Ruangan (String: TERANG/REDUP/GELAP)
    Blynk.virtualWrite(V3, kuningON ? 1 : 0);     // V3: LED Kuning (Integer: 0 atau 1)
    Blynk.virtualWrite(V4, merahON  ? 1 : 0);     // V4: LED Merah  (Integer: 0 atau 1)
  }
}

void setup() {
  Serial.begin(115200);
  delay(800);

  pinMode(PIN_LED_KUNING, OUTPUT);
  pinMode(PIN_LED_MERAH, OUTPUT);
  setLampu(false, false);

  analogReadResolution(12);
  pinMode(PIN_LDR, INPUT);

  Serial.println();
  Serial.println("====================================================");
  Serial.println("   SMART CLASSROOM + BLYNK IoT (INTERVAL 3 DETIK)   ");
  Serial.println("====================================================");

  // Tes nyala bergantian saat baru hidup: Kuning dulu, lalu Merah
  Serial.println("[TES 1] Menyalakan LED KUNING saja...");
  setLampu(true, false);
  delay(700);

  Serial.println("[TES 2] Menyalakan LED MERAH saja...");
  setLampu(false, true);
  delay(700);

  setLampu(false, false);
  delay(300);

  // Inisialisasi LCD I2C
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setTimeOut(50);

  uint8_t alamatLCD = 0x27;
  Wire.beginTransmission(0x27);
  if (Wire.endTransmission() == 0) {
    alamatLCD = 0x27;
    Serial.println("[BERHASIL!] LCD Terdeteksi di Alamat 0x27!");
  } else {
    Wire.beginTransmission(0x3F);
    if (Wire.endTransmission() == 0) {
      alamatLCD = 0x3F;
      Serial.println("[BERHASIL!] LCD Terdeteksi di Alamat 0x3F!");
    } else {
      Serial.println("[INFO] LCD belum terdeteksi / putar kontras belakang LCD.");
    }
  }

  lcd = new LiquidCrystal_I2C(alamatLCD, 16, 2);
  lcd->init();
  lcd->backlight();
  lcd->clear();

  lcd->setCursor(0, 0);
  lcd->print("SMART CLASSROOM");
  lcd->setCursor(0, 1);
  lcd->print("Konek Blynk...");

  // Hubungkan ke WiFi & Server Blynk
  Serial.print("Menghubungkan ke WiFi & Blynk...");
  Blynk.begin(BLYNK_AUTH_TOKEN, ssid, pass);

  lcd->clear();
  lcd->setCursor(0, 0);
  lcd->print("BLYNK CONNECTED!");
  lcd->setCursor(0, 1);
  lcd->print("SISTEM AKTIF...");
  delay(1000);
  lcd->clear();

  // Jalankan pengambilan data setiap 3 detik (3000 ms)
  timer.setInterval(3000L, bacaSensorDanKirimBlynk);

  // Panggil sekali langsung saat awal menyala tanpa menunggu 3 detik pertama
  bacaSensorDanKirimBlynk();
}

void loop() {
  Blynk.run();
  timer.run();
}