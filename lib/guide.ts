export type Hardware = { cpu: string | null; threads: number | null; gpus: [string,number][]; ram_mb: number | null }
export const goals = ["Rekabetçi", "Dengeli", "Görüntü Kalitesi"] as const
type Reference = [number | string, string, number, number | null, string, string, number, string, string, string, string]

// Publisher Windows requirements checked on 2026-12-16. Targets are suggested tests,
// not measured FPS or promises about the available menus in a particular build.
const references: Reference[] = [
  [730,"Counter-Strike 2",8,null,"i5-750 · 4 iş parçacığı","DX11 · Shader Model 5",1,"aynı demoda dumanların açıldığı anı","Efekt yükünü azaltıp nişangâh tepkisini karşılaştır.","Oyuncu gölgelerini koruyup parçacık ayrıntısını azalt.","Uzak hedeflerin kenarlarında tırtıklanmayı kontrol et."],
  [578080,"PUBG: BATTLEGROUNDS",8,16,"i5-4430 / FX-6300","GTX 960 / R7 370",2,"kalabalık bir şehre inişi","Çevre efektlerini kıs, uzak oyuncuların görünürlüğünü kontrol et.","Görüş mesafesini sabit tutup gölgeleri karşılaştır.","Binaların uzaktan netliğine ve doku yüklenmesine bak."],
  [1172470,"Apex Legends",6,8,"FX-4350 / i3-6300","HD 7790 / GTX 950",0,"antrenman alanında hızlı dönüşleri","Parçacık ve gölge yükünü düşürerek hedef takibini dene.","Doku bütçesini bellek kullanımına göre ayarla.","İnce tellerdeki kırılmayı ve uzak doku netliğini karşılaştır."],
  [252490,"Rust",12,16,"Ryzen 5 1400 / i5-6600","RX 470 / GTX 1060 / Arc A580",0,"büyük bir üssün çevresindeki yürüyüşü","Bitki ve gölge ayrıntısını azalt.","Uzak yapıların görünürlüğünü koruyarak efektleri azalt.","Doku ayrıntısını artırırken üs yakınındaki takılmaları izle."],
  [1085660,"Destiny 2",6,8,"i3-3250 / FX-4350","GTX 660 / HD 7850",2,"yoğun bir çatışmadaki patlamaları","Hareket bulanıklığını kapatmayı dene.","Ortam ayrıntısı ile efekt yükünü karşılaştır.","Işıklı yüzeylerde gölge ve yansıma kalitesini kontrol et."],
  [1245620,"ELDEN RING",12,16,"i5-8400 / Ryzen 3 3300X","GTX 1060 3 GB / RX 580 4 GB",3,"açık arazide aynı atlı rotayı","Çim ve gölge ayrıntısını düşürüp kaçınma tepkisini dene.","Bitki örtüsünü bir kademe kısarak ufuk çizgisini kontrol et.","Uzak kalelerin netliğini ve gölge geçişlerini karşılaştır."],
  [227300,"Euro Truck Simulator 2",8,12,"i5-6400 / Ryzen 3 1200","GTX 660 / RX 460 / HD 630",2,"şehir merkezinde aynı kavşağı","Ayna ayrıntısını bir kademe azaltıp direksiyon tepkisine bak.","Ayna mesafesini koruyup yansımaları azalt.","Tabelaların okunabildiği mesafeyi karşılaştır."],
  [2357570,"Overwatch",6,8,"Core i3 / Phenom X3 8650","GTX 600 / HD 7000 serisi",0,"kalabalık bir takım savaşını","Efekt yoğunluğunu azaltıp hedef takibini dene.","Karakter sınırlarını net tutarak arka planı sadeleştir.","Model ve kenar kalitesini parlak sahnelerde karşılaştır."],
  [359550,"Rainbow Six Siege",8,8,"Ryzen 3 3100 / i3-8100","GTX 1650 / RX 5500 XT / Arc A380",4,"aynı koridordaki hızlı dönüşü","Yansımaları azaltıp nişan tepkisini dene.","Oyuncu gölgelerini koruyup çevre ayrıntısını azalt.","İnce yüzeylerde kenar yumuşatmayı karşılaştır."],
  [1551360,"Forza Horizon 5",8,16,"i5-4460 / Ryzen 3 1200","GTX 970 / RX 470 / Arc A380",0,"aynı yarışın startını","Araç yansımalarını azaltıp direksiyon tepkisini ölç.","Çevre detayını koruyup gölgeleri düşür.","Yağmurda yol yüzeylerini ve araç kaplamasını karşılaştır."],
  [1086940,"Baldur’s Gate 3",8,16,"i5-4690 / FX-8350","GTX 970 / RX 480 / Arc A380",4,"kalabalık bir meydandaki kamera dönüşünü","Kalabalık ve gölge ayrıntısını azalt.","Diyalog netliğini koruyup ortam efektlerini azalt.","Karakter yüzlerine ve ışık geçişlerine bak."],
  [570,"Dota 2",4,null,"2,8 GHz çift çekirdek","GeForce 8600 / HD 2600",0,"bir tekrardaki takım savaşını","Çevresel efektleri azaltıp komut tepkisini dene.","Yeteneklerin okunabilirliğini koruyarak su ayrıntısını düşür.","Zemin ve karakter gölgelerinin kalitesini karşılaştır."],
  [1623730,"Palworld",16,32,"i5-9400F","GTX 1660",0,"çok sayıda Pal bulunan üssü","Gölge ve efekt yükünü azalt.","Görüş mesafesini koruyarak ot ayrıntısını kıs.","Uzak nesnelerde doku ve gölge geçişlerine bak."],
  [238960,"Path of Exile",8,16,"2,6 GHz dört çekirdek","GTX 650 Ti / HD 7850",0,"yoğun bir haritadaki yaratık grubunu","Efektler yoğunken gölgeleri azalt.","Yeteneklerin okunaklılığını koruyarak ışık yükünü düşür.","Parlak efektlerin ayrıntısını kontrol et."],
  [244210,"Assetto Corsa",2,6,"Athlon X2 / Core 2 Duo","Radeon HD 6450 / GeForce 460",0,"aynı pistte kalabalık bir startı","Ayna ve yansıma yükünü düşür.","Rakip görünürlüğünü koruyarak pist ayrıntısını ayarla.","Uzak fren tabelalarında netliği karşılaştır."],
  [3527290,"PEAK",8,16,"Core i5 2,5 GHz","GTX 1060 / RX 6600 XT",0,"tırmanışta kamerayı çevirdiğin anı","Çevre ayrıntısını azaltıp tutunma tepkisini karşılaştır.","Gölge yükü ile kaya yüzeylerinin netliğini dengele.","Uzak kaya kenarlarındaki kırılmayı kontrol et."],
  [1326470,"Sons Of The Forest",12,16,"i5-8400 / Ryzen 3 3300X","GTX 1060 3 GB / RX 570 4 GB",3,"orman içinde sabit bir rotayı","Bitki ve gölge ayrıntısını azalt.","Ağaç görünürlüğünü koruyup zemin efektlerini kıs.","Yaprakların ve su yüzeyinin ayrıntısını karşılaştır."],
  [3241660,"R.E.P.O.",8,8,"i5-6600","GTX 970",0,"çok eşyalı bir odadaki dönüşleri","Gölge yükünü düşürerek nesne taşıma tepkisine bak.","Karanlık alanların görünürlüğünü koru.","Işık ve yüzey ayrıntısını karşılaştır."],
  ["valorant","VALORANT",4,null,"i3-540","Intel HD 4000 · harici kartta 1 GB",1,"poligonda aynı hedef serisini","Efektleri azaltıp seri hedef geçişlerini dene.","Model netliğini koruyup çevre ayrıntısını azalt.","Uzak hedeflerde kenar netliğini karşılaştır."],
  ["leagueoflegends","League of Legends",2,4,"i3-530 / FX-4100","GeForce 400 / HD 6570 / HD 4600",1,"tekrarda aynı takım savaşını","Ortam efektlerini azaltıp komutlara verilen tepkiye bak.","Karakter ayrıntısını koruyup gölgeleri azalt.","Şampiyon modelleri ve zemin ayrıntılarını karşılaştır."],
]

export const guides = references.map(([id,title,min,rec,cpu,gpu,vram,scene,...tips]) => ({
  title,min,rec,cpu,gpu,vram,scene,tips,source: typeof id === "number" ? "steam:"+id : "riot:"+id,
  url: typeof id === "number" ? `https://store.steampowered.com/app/${id}/` :
    id === "valorant" ? "https://support-valorant.riotgames.com/hc/en-us/articles/360044136134" :
    "https://support-leagueoflegends.riotgames.com/hc/en-us/articles/201752654",
}))

export function recommendation(game: typeof guides[number], goal: number, hw: Hardware) {
  const ram = hw.ram_mb && Math.round(hw.ram_mb / 1024)
  const dedicated = Math.max(0,...hw.gpus.map(g => g[1]))
  if (ram && ram < game.min) return `Windows yaklaşık ${ram} GB kullanılabilir toplam bellek bildiriyor. Önce ${game.min} GB alt sınırını kontrol et. Bu sistem için grafik profili öneremiyoruz.`
  if (game.source === "steam:730" && hw.threads && hw.threads < 4) return "İşlemci, belirtilen dört iş parçacığı koşulunu karşılamıyor."
  const limited = (game.rec && ram && ram < game.rec) || (dedicated && dedicated < game.vram * 1024)
  const start = limited ? "Bellek payı sınırlı olabilir. Düşük ayrıntıyla başla, doku yükünü artırmadan önce takılmaları kontrol et." :
    ["Düşük ayrıntı düzeyinden başla. En yüksek anlık FPS yerine tutarlı tepkiyi izle.",
    "Orta ayrıntı düzeyinden başla. Her denemede bir ayarı değiştir.",
    "Ekranın doğal çözünürlüğünde başla. Akıcılık korunuyorsa ayrıntıyı kademeli artır."][goal]
  return `${start} Karşılaştırma için ${game.scene} tekrar dene. ${game.tips[goal]}`
}
