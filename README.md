# Kalorimatik

Kişisel kalori ve antrenman takibi. Derleme adımı yok, düz HTML/CSS/JS.

## Yayınlama (GitHub Pages, ücretsiz)
1. github.com’da `terazi` adında **Public** bir depo aç. Ücretsiz hesapta Pages için Public gerekir. Depoda sadece uygulama kodu durur, kayıtların GitHub’a gitmez.
2. “uploading an existing file” bağlantısına bas, bu klasörün **içindekileri** sürükle, “Commit changes” de.
3. Settings > Pages > Source: “Deploy from a branch”, Branch: `main`, klasör: `/ (root)`, Save.
4. Birkaç dakika sonra adres hazır olur: `https://KULLANICI-ADIN.github.io/terazi/`
5. iPhone’da adresi **Safari** ile aç, Paylaş > Ana Ekrana Ekle. Bilgilerini **ana ekrandaki simgeden** açtıktan sonra gir: Safari sekmesi ile simgenin kayıtları ayrıdır.

Kalorimatik yedeklerini (`kalorimatik-TARİH.json`) bu depoya yükleme, herkes görebilir.

## Mac’te deneme
    npm start      # http://localhost:8000
    npm test       # hesaplama testleri (Node 20+)

## Dosyalar
- `logic.js` hesaplamalar, `logic.test.js` testleri
- `app.js` ekranlar, `store.js` telefondaki kayıt, `foods.js` Türkçe gıda listesi (İngilizce adıyla da aranır), `foods-en.js` geniş İngilizce liste, `dishes.js` ev yemekleri
- `sw.js` internetsiz çalışma. Güncelleme yükleyince yeni sürüm ikinci açılışta gelir.

## Hesaplar
- Temel yakım: Mifflin-St Jeor × 1,2. En az 6 tartı, 14 gün ve günlerin %80’inde yemek kaydı olunca, son 28 günün kilo değişimiyle (1 kg ≈ 7700 kcal) düzeltilir.
- Aktivite: (MET − 1,2) × kilo × saat. 1,2 zaten temel yakımda sayıldığı için düşülür.
- Saat verisi girilen günde aktivite olarak yalnızca o sayılır ve temel yakımdaki hareket payı (bazalın %10’u) düşülür.
- Günlük limit: temel yakım − açık hedefi ya da Ayarlar’da elle yazılan sayı. Aktivite limite eklenmez, ana ekranda ayrıca gösterilir. İlerleme’deki günlük açık aktiviteyi de sayar.
- Karbonhidrat: USDA değerinden lif düşülür, etiketlerle aynı tanım olsun diye.

Kaynaklar: USDA SR28 (kamu malı), Open Food Facts (ODbL), ZXing (MIT, `zxing-LICENSE.txt`).

TürKomp verisi bu depoda yoktur ve yüklenmemelidir: başka bir veri tabanına aktarmak TÜBİTAK ile sözleşme ister. Uygulama, senin tek tek yapıştırdığın gıdayı sadece telefonuna kaydeder.
