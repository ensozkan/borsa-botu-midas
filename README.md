# borsa-botu-midas

BIST için kendime yaptığım piyasa yapıcı bot. seçtiğin 1-3 hissede sürekli alış ve satış emri bekletiyor, aradaki küçük farktan kazanmaya çalışıyor. fiyatı ve kademeleri telegramdaki Veri Terminali'nden okuyor, istersen emirleri de Midas üzerinden kendisi gönderiyor

her şey panelden yönetiliyor, kod bilmene ya da dosya düzenlemene gerek yok

> **baştan söyleyeyim:** bu yatırım tavsiyesi değil, kendi deneme projem. para kazandırdığına dair bi kanıtım yok, kaybettirebilir de. gerçek emri açarsan kendi paranla risk alırsın, sorumluluk sende

## ücretli mi

hayır, tamamen ücretsiz. bot bedava, Veri Terminali'ni kullanmak ücretsiz, Midas da BIST'te alış satıştan komisyon almıyor. yani bu botu kullanmak için kimseye para ödemiyorsun

## ne lazım

- Windows bilgisayar
- Google Chrome
- [Node.js](https://nodejs.org) 24 ya da üstü
- telegram hesabı. her hisse için ayrı bi hesap gerekiyor, tek hesabın varsa tek hisseyle çalışır, 3 hesabın varsa 3 hisseye kadar çıkarsın
- gerçek emir göndermek istersen Midas hesabı. sadece sanal deneyeceksen gerek yok

## nasıl kurulur

1. bu sayfada yeşil **Code** butonuna bas, **Download ZIP** de, inen dosyayı bi klasöre çıkar
2. klasördeki `BASLAT-PIYASA-YAPICI.cmd` dosyasına çift tıkla. siyah bi pencere açılır, onu kapatma, bot orda çalışıyor
3. panel tarayıcıda kendisi açılır, açılmazsa `http://localhost:4175` yaz
4. paneldeki **Kurulum ve bağlantılar** kısmında **Pencereyi aç**a bas, açılan chrome penceresinde telegrama gir. şifreni bota yazmıyorsun, normal telegram girişi
5. Veri Terminali telegramdaki `@ucretsizderinlikbot` içinde, pencere zaten o sohbeti açıyor. ilk seferde orda da başlatman gerekebilir

bu kadar, sanal modda çalışmaya hazır

## nasıl kullanılır

paneldeki **Ayarlar** kısmından

- **Hisseler:** kaç hisseyle çalışacağını ve hangileri olacağını seç. seans açıkken çok işlem gören hisselerin listesini getirtip ordan da seçebilirsin
- **Para:** hisse başına bütçe, günlük zarar sınırı, stop, düşen hissede alış yapmasın mı
- **Saatler:** alış kaçta başlasın kaçta bitsin, kalan mal kaçta satılsın, günde en çok kaç emir gitsin
- **Korunanlar:** elinde tuttuğun, botun hiç dokunmamasını istediğin hisseler

bot iş günleri 09:50'de kendisi başlıyor, siyah pencere açık kalsın yeter. bilgisayar da uyku moduna geçmesin

aynı wifideki telefondan da paneli açabilirsin, adresi siyah pencerede yazıyor. o adresi kimseyle paylaşma

### telefondan uzaktan yönetmek

dışardayken de botu takip edip yönetmek için android uygulaması var, aynı wifide olman gerekmiyor

1. telefona [borsa-takip.apk](telefon/borsa-takip.apk) dosyasını indirip kur (android 10 ve üstü). telefon bilinmeyen kaynak diye sorabilir, izin vermen gerekiyor
2. paneldeki **Ayarlar > Telefon** kısmında bi şifre belirle, **Kaydet**e bas
3. aynı şifreyi telefondaki uygulamaya yaz, eşleşirler. kullanıcı adı, üyelik yok

panelde ne varsa telefonda da var: kâr zarar, emirler, grafik, gerçek emri açıp kapatma, hisse para ve saat ayarları. telegram ve midas girişi yine bilgisayardan yapılıyor. bilgisayar ve bot açık olmalı

veri bilgisayarından şifrelenip ücretsiz ortak sunuculardan (emqx, hivemq) geçiyor, içini sadece şifreyi bilen görür. **şifreyi bilen gerçek emri de açabilir**, o yüzden paneldeki **Şifre üret**i kullan, kimseyle paylaşma. bu sunucular bazen çalışmayabilir, o zaman telefon bağlanamaz ama bot çalışmaya devam eder, yani acil durumda telefondan kapatabileceğine güvenme

### gerçek emir göndermek

bot hep kapalı başlar, gerçek emri sadece sen panelden açarsın. önce birkaç gün sanalda izlemeni tavsiye ederim

1. chrome'da `chrome://extensions` aç, sağ üstten **Geliştirici modu**nu aç, **Paketlenmemiş öğe yükle**ye bas ve `midas-eklenti` klasörünü seç
2. Midas Atlas'a kendi hesabınla gir. ekranda her hisse için bi grafik, Pozisyonlar ve filtresiz Emir geçmişi aynı anda görünsün
3. panelde **Otomatik gönder**e bas

açıkken hisse ve para ayarı değişmiyor, değiştirmek için önce kapat

**dikkat:** stop Midas'ta değil botun içinde duruyor. bilgisayar, chrome ya da internet giderse stop çalışmaz, elindeki mal öylece kalır

## bot nasıl çalışıyor

- Veri Terminali ekranını yarım saniyede bir okuyor, fiyat kademe ve geçen işlemlere bakıyor
- bütçeyi 5 parçaya bölüyor, alışta ve satışta 3'er kademe emir bekletiyor
- borsada en büyük dert sıraya en arkadan girmek. o yüzden emri durduk yere iptal edip yenilemiyor, fiyat emirden uzaklaşınca yeniliyor, böylece sıradaki yerini koruyor
- sırada kaçıncı olduğunu kademedeki lottan ve geçen işlemlerden tahmin ediyor
- alış dolunca üstüne satış koyuyor, satış dolunca yeniden alıyor
- son 1 saatte %0,25'ten fazla düşen hissede alış yapmıyor (panelden kapatılabiliyor)
- stop, günlük zarar sınırı ve günlük emir sınırı var, gün sonunda elinde kalan malı satıyor
- chrome, telegram ya da terminal kapanırsa kendisi geri açıyor

## kazandırıyor mu

bunu kanıtlamak için yeterince veri toplamadım bi kaç günlük veriden çıkarttığım sonuç şöyle: yükselen piyasada evet, yatay piyasada dalgalı hafif pozitif, düşen piyasada zararda bu yüzden piyasa düşerken bot alım satımı durduruyor bu ayarı panelden ayarlayabiliyorsunuz 

dezavantajı emrin Midas'a gitmesi 2-3 s saniye sürüyor yani bu botu ücretli profesyonel api botları ile kıyaslama, fiyat hızlı dönünce geç kalıyor. veri az, o yüzden bu rakamlara da kesin gözüyle bakma

## kurcalamak isteyenlere

```
npm test
npm run tekrar
```

ilki testleri çalıştırıyor, sahte sayfalarla chrome açıyor, gerçek hesaba dokunmuyor. ikincisi kaydettiğin günlerde ayarları deniyor

telefon uygulamasını kendin derlemek istersen `node telefon/derle.js`, gerekenler dosyanın başında yazıyor

## Midas ve Veri Terminali'ne not

bu kişisel bi proje, Midas'la ya da Veri Terminali'yle resmi bi bağlantım yok. bu projeyle ilgili bi şikayetiniz ya da rahatsız olduğunuz bi şey varsa bana ulaşın, konuşup çözeriz

**iletişim:** geleminel@gmail.com
