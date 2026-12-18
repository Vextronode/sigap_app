// Katalog gempa tiruan untuk uji alur alert (branch uji/bmkg-tiruan).
// Semua Wilayah berawalan [SIMULASI]. Jarak ke Desa Cibenda (-7.6838, 108.5610) dihitung
// dengan Haversine. Gempa hanya muncul di feed bila M >= 5,0 (gempaterkini) atau dirasakan
// (gempadirasakan), sama seperti feed BMKG asli.
//
// berakhirDalamMenit: DateTime diisi mundur sehingga masa aktif 24 jam habis dalam N menit.

export const SKENARIO = {
  "jauh-papua": {
    lakon: "A1",
    keterangan: "M6,0 di Papua (~3.540 km), tidak dirasakan di Jawa Barat",
    harapan: "Tetap GREEN; tidak ada alert, push, atau SID",
    lat: -2.95, lon: 140.2, magnitudo: 6.0, kedalaman: 25,
    wilayahTerkini: "72 km BaratDaya JAYAPURA-PAPUA",
    wilayahDirasakan: "Pusat gempa berada di laut 72 km Barat Daya Jayapura",
    dirasakan: "",
  },
  "parigi-moutong": {
    lakon: "A2",
    keterangan: "M5,5 di Sulawesi Tengah (~1.530 km), dirasakan di Parigi Moutong",
    harapan: "Tetap GREEN; 'Parigi Moutong' tidak dihitung sebagai Parigi",
    lat: -0.45, lon: 120.35, magnitudo: 5.5, kedalaman: 10,
    wilayahTerkini: "18 km TimurLaut PARIGIMOUTONG-SULTENG",
    wilayahDirasakan: "Pusat gempa berada di darat 18 km Timur Laut Parigi Moutong",
    dirasakan: "III Parigi Moutong, II-III Palu, II Poso",
  },
  "waspada-laut": {
    lakon: "A3",
    keterangan: "M5,1 di laut ~84 km dari desa, tidak dirasakan",
    harapan: "Alert YELLOW baru; push [WASPADA]; SID PUT level waspada; perangkat YELLOW",
    lat: -8.4, lon: 108.8, magnitudo: 5.1, kedalaman: 20,
    wilayahTerkini: "80 km Selatan PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 80 km Selatan Pangandaran",
    dirasakan: "",
  },
  "susulan-kecil": {
    lakon: "A4",
    keterangan: "M3,9 ~77 km dari desa, dirasakan di Cilacap saja",
    harapan: "Alert diperpanjang tanpa push; SID PUT dengan expires_at baru",
    lat: -8.35, lon: 108.75, magnitudo: 3.9, kedalaman: 15,
    wilayahTerkini: "74 km Selatan PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 74 km Selatan Pangandaran",
    dirasakan: "II Cilacap",
  },
  "siaga-cibenda": {
    lakon: "A6",
    keterangan: "M5,4 ~35 km dari desa, dirasakan di Cibenda, Parigi, Pangandaran",
    harapan: "Alert ORANGE baru; push [SIAGA] urgency high; SID naik ke siaga; perangkat ORANGE",
    lat: -7.95, lon: 108.4, magnitudo: 5.4, kedalaman: 15,
    wilayahTerkini: "33 km BaratDaya PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 33 km Barat Daya Pangandaran",
    dirasakan: "III Cibenda, III Parigi, II-III Pangandaran, II Ciamis",
  },
  "siaga-besar": {
    lakon: "A7",
    keterangan: "M6,5 ~74 km dari desa, dirasakan di Cibenda (naik >= 1,0 dari M5,4)",
    harapan: "Alert ORANGE baru dan push [SIAGA] baru",
    lat: -8.3, lon: 108.3, magnitudo: 6.5, kedalaman: 25,
    wilayahTerkini: "70 km BaratDaya PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 70 km Barat Daya Pangandaran",
    dirasakan: "IV Cibenda, IV Parigi, IV Pangandaran, III Ciamis, III Tasikmalaya, II Bandung",
  },
  "dirasakan-jauh": {
    lakon: "A8",
    keterangan: "M5,6 ~200 km dari desa (di luar radius), dirasakan di Pangandaran",
    harapan: "Dianggap relevan; level tetap ORANGE, diperpanjang tanpa push",
    lat: -8.95, lon: 107.25, magnitudo: 5.6, kedalaman: 30,
    wilayahTerkini: "150 km BaratDaya GARUT-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 150 km Barat Daya Garut",
    dirasakan: "III Garut, II-III Tasikmalaya, II Pangandaran",
  },
  "berakhir-siaga": {
    lakon: "B1",
    keterangan: "M5,0 ~27 km dari desa, dirasakan di Cibenda; masa aktif habis 4 menit lagi",
    harapan: "Bersama berakhir-waspada: alert ORANGE baru dan push [SIAGA]",
    lat: -7.9, lon: 108.45, magnitudo: 5.0, kedalaman: 10,
    wilayahTerkini: "25 km BaratDaya PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 25 km Barat Daya Pangandaran",
    dirasakan: "III Cibenda, II Parigi",
    berakhirDalamMenit: 4,
  },
  "berakhir-waspada": {
    lakon: "B1",
    keterangan: "M5,2 ~85 km dari desa, tidak dirasakan; masa aktif habis 10 menit lagi",
    harapan: "Menit 4: alert YELLOW baru tanpa push. Menit 10: GREEN, push [AMAN] sekali, SID /end",
    lat: -8.45, lon: 108.6, magnitudo: 5.2, kedalaman: 20,
    wilayahTerkini: "82 km Selatan PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 82 km Selatan Pangandaran",
    dirasakan: "",
    berakhirDalamMenit: 10,
  },
  "potensi-tsunami": {
    lakon: "E1",
    keterangan: "M7,1 di laut ~84 km dari desa, Potensi tsunami, tidak dirasakan; berakhir 10 menit lagi",
    harapan: "Estimasi WASPADA: alert YELLOW; status tsunami WASPADA; SID tipe tsunami; perangkat YELLOW",
    lat: -8.4, lon: 108.8, magnitudo: 7.1, kedalaman: 10,
    wilayahTerkini: "80 km Selatan PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 80 km Selatan Pangandaran",
    dirasakan: "",
    potensiTsunami: true,
    berakhirDalamMenit: 10,
  },
  "parigi-sulteng": {
    lakon: "E2",
    keterangan: "M5,5 di Sulawesi Tengah (~1.530 km), dirasakan di 'Parigi'",
    harapan: "Tetap GREEN; Parigi di luar radius tidak dihitung (ADR-062)",
    lat: -0.45, lon: 120.35, magnitudo: 5.5, kedalaman: 10,
    wilayahTerkini: "18 km TimurLaut PARIGIMOUTONG-SULTENG",
    wilayahDirasakan: "Pusat gempa berada di darat 18 km Timur Laut Parigi Moutong",
    dirasakan: "III Parigi, II-III Palu, II Poso",
  },
  "parigi-dekat": {
    lakon: "E3",
    keterangan: "M5,1 ~35 km dari desa, dirasakan hanya di 'Parigi'; berakhir 10 menit lagi",
    harapan: "Alert ORANGE; push [SIAGA]; SID siaga; perangkat ORANGE (ADR-062)",
    lat: -7.95, lon: 108.4, magnitudo: 5.1, kedalaman: 15,
    wilayahTerkini: "33 km BaratDaya PANGANDARAN-JABAR",
    wilayahDirasakan: "Pusat gempa berada di laut 33 km Barat Daya Pangandaran",
    dirasakan: "III Parigi",
    berakhirDalamMenit: 10,
  },
};

/** Field yang boleh diubah lewat `revisi`, beserta pengurainya. */
export const FIELD_REVISI = {
  magnitudo: Number,
  kedalaman: Number,
  dirasakan: String,
};
