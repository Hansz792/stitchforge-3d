# Követelményspecifikáció – 3D-nyomtatható Keresztszemes (Cross-Stitch) Sablon Generátor & MakerWorld Crowdfunding Projekt

## 1. Projekt Összefoglaló

### Termékvízió
Böngészőalapú (React + Three.js), **100% kliensoldali 3D-nyomtatható Keresztszemes (Cross-Stitch) Sablon Generátor, Mintatervező és Lépésről lépésre PDF Készítő** webalkalmazás, valamint a hozzá kapcsolódó kész STL/3MF mintakollekció **MakerWorld Crowdfunding** kampányhoz.

### Célcsoport
- 3D nyomtatós makerek
- Kézműves és DIY alkotók
- Egyedi ajándékkészítők
- Kisvállalkozók (Commercial License birtokosok)

### MoSCoW Prioritási Jelmagyarázat
| Prioritás | Jelentés | Alkalmazási kör |
| :--- | :--- | :--- |
| `Must` | **Kötelező** | MVP / kampányalap – enélkül a projekt vagy a kampány nem indulhat el. |
| `Should` | **Fontos** | Kampány indulásra / Core verzióhoz erősen ajánlott funkciók és elemek. |
| `Could` | **Kívánatos** | Stretch Goal / későbbi bővítésként megvalósítható funkciók. |
| `Won't` | **Kizárt (jelenlegi körben)** | Tudatosan kizárt elemek (pl. fizikai termékek gyártása/postázása, szerveroldali képfeldolgozás vagy fiókrendszer az MVP-ben). |

---

## 2. MakerWorld Crowdfunding Platform Követelmények (`REQ-MW`)

| ID | Prioritás | Követelmény neve | Részletes leírás |
| :--- | :---: | :--- | :--- |
| `REQ-MW-01` | `Must` | **Csak digitális jutalmak** | Kizárólag digitális fájlok adhatók jutalomként (STL/3MF csomagok, webalkalmazás hozzáférés / offline csomag, PDF minták, kereskedelmi licenc); fizikai termékek gyártása és postázása tiltott. |
| `REQ-MW-02` | `Must` | **Tiltott kategóriák és jogtisztaság** | Nincs pusztán AI-generált tartalom, nincs jogvédett vagy trademark-sértő minta (pl. Disney, Pokémon stb.), kizárólag 100% saját vagy megfelelő licencű demó minták használhatók, és tilos minden egészségügyi/orvosi állítás. |
| `REQ-MW-03` | `Must` | **Meghívásos jelentkezési csomag (`models@MakerWorld.com`)** | `[Crowdfunding project application]` tárgyú bemutatkozó e-mail, MakerWorld profil link, rövid projekt-Pitch, működő MVP demó és látványos 3D renderek + valódi, kinyomtatott és kihímzett tesztfotók. |
| `REQ-MW-04` | `Must` | **Kampányoldal kötelező elemei** | Meggyőző történet (Story), nagy felbontású vizuális anyagok (fotók, 360° nézet, GIF/videó a teljes folyamatról: kép → generátor → 3D nyomtatás → hímzés → kész tárgy), részletes műszaki leírás, ütemterv (Timeline), kockázatok és megoldások (Risks & Challenges), FAQ, egyértelmű Call to Action. |
| `REQ-MW-05` | `Must` | **Jutalom-szintek (Pledge Tiers)** | Több árkategória kialakítása: (1) belépő/támogatói tier, (2) Core tier (generátor + alap 3MF/STL sabloncsomag), (3) All-in-One tier (bővített keretek/kiegészítők + kész mintakollekció PDF-fel), (4) limitált darabszámú **Commercial License** tier (kész fizikai nyomatok/hímzett termékek értékesítéséhez – a szoftver továbbértékesítése nélkül). |
| `REQ-MW-06` | `Should` | **Exkluzív backer tartalom & Stretch Goals** | Kampány-exkluzív keretformák/mintacsomagok és átlátható Stretch Goal mérföldkövek meghatározása. |
| `REQ-MW-07` | `Should` | **Late Pledge és közösségi terv** | Late Pledge opció magasabb árazással, előzetes közösségi promóciós terv (MakerWorld fórum, Reddit r/3Dprinting, r/CrossStitch, r/BambuLab, Instagram/TikTok, influenszer outreach), rendszeres backer update ütemezés és utólagos metrikakövetés. |

---

## 3. 3D Nyomtatási & Fizikai Hímzési Mérnöki Követelmények (`REQ-3D`)

| ID | Prioritás | Követelmény neve | Részletes leírás |
| :--- | :---: | :--- | :--- |
| `REQ-3D-01` | `Must` | **FDM 0.4 mm fúvóka-kompatibilitás** | A generált lyukak közötti minimális falvastagság ≥ 0.8 mm (ajánlott ≥ 1.0 mm, legalább 2 falperiméter), automatikus figyelmeztetéssel, ha a felhasználó túl sűrű rácsot vagy túl nagy lyukat választ. |
| `REQ-3D-02` | `Must` | **Parametrikus rácsosztás (Pitch / Count) és lyukgeometria** | Előre definiált, 3D nyomtatáson bevált sűrűségek (pl. 6 ct / ~4.2 mm, 8 ct / ~3.2 mm, 10 ct / ~2.54 mm, 11 ct / ~2.3 mm) + egyedi mm-es pitch, állítható lyukátmérő (tipikusan 1.1–1.8 mm a #22–#26 tompa hímzőtűhöz és 2–6 szálas fonalhoz), kör vagy lekerekített négyzet lyukforma. |
| `REQ-3D-03` | `Must` | **Alaplap vastagság és merevség** | Állítható lapvastagság (alapértelmezett 1.6 mm, tartomány 1.0–3.0 mm) + opcionális megerősített perem/keret, hogy feszítéskor ne vetemedjen, de a tű kényelmesen átérjen rajta. |
| `REQ-3D-04` | `Must` | **Hibamentes (Watertight / 2-Manifold) Binary STL export** | Kifelé mutató normálvektorok, nulla nem-manifold él vagy önmetszés, közvetlenül és hiba nélkül szeletelhető Bambu Studio / OrcaSlicer / PrusaSlicer programokban. |
| `REQ-3D-05` | `Must` | **Nyomtatóágy méret-ellenőrzés** | Valós mm méretek kijelzése és előre beállított ágyméret-figyelmeztetések (pl. Bambu Lab A1 mini 180×180 mm, A1/P1S/X1C 256×256 mm, egyedi méret). |
| `REQ-3D-06` | `Must` | **Alapvető külső formák és rögzítések** | Téglalap/négyzet, lekerekített kártya, kör (hímzőkarika stílus), opcionális kulcstartó-fül (keychain loop) vagy falikép-akasztólyuk. |
| `REQ-3D-07` | `Should` | **Egyedi kontúr kivágás (SVG / kép sziluett alapján)** | A feltöltött SVG vagy átlátszó PNG körvonalát követő, állítható margójú (offset) 3D alaplap generálása. |
| `REQ-3D-08` | `Should` | **Fonalbarát élek & Funkcionális kiegészítők** | Opcionális lyuk-letörés (chamfer) a fonal rojtolódása ellen, hátoldali mágnesfészek (pl. 6×2 mm / 8×2 mm), valamint **Snap-fit / rápattintható hátlap takaró** (elrejti a hátoldali szálvezetést) és asztali állvány/talp. |
| `REQ-3D-09` | `Could` | **Többszínű 3MF export (AMS-ready) & Moduláris darabolás (Tiling)** | Külön színes keret/alaplap 3MF-ben, illetve nagy minták összepattintható csempékre bontása kisebb nyomtatóágyhoz. |

---

## 4. Webalkalmazás Funkcionális Követelmények (`REQ-APP`)

| ID | Prioritás | Követelmény neve | Részletes leírás |
| :--- | :---: | :--- | :--- |
| `REQ-APP-01` | `Must` | **Kép importálás (PNG, JPG, WebP)** | Feltöltés kliensoldalon, automatikus átméretezés a választott öltésrácsra (pl. 10×10 – 100×100), fényerő/kontraszt előállítás, átlátszóság (alpha) kezelése üres háttérként. |
| `REQ-APP-02` | `Must` | **SVG importálás** | SVG beolvasása, tiszta raszterizálása a keresztszemes rácsra (és később kontúr kinyerése a 3D formához). |
| `REQ-APP-03` | `Must` | **DMC fonal-színpaletta és színkvantálás** | Automatikus színcsökkentés (állítható max. színszám, pl. 2–24), észlelési távolság (**CIELAB Delta-E**) alapú párosítás valódi **DMC** fonal-kódokhoz (kód, név, RGB), opcionális dithering (be/ki) és magányos 1-pixeles zaj („confetti”) szűrés. |
| `REQ-APP-04` | `Must` | **Beépített Mintaszerkesztő (Pattern Editor)** | Rajzolás üres vásznon vagy importált minta javítása: ceruza, radír, kitöltés (flood fill), pipetta, Undo/Redo, 10×10-es számozott segédrács, zoom/pan, szimbólum-nézet be/ki, színek cseréje/összevonása. |
| `REQ-APP-05` | `Must` | **Lyuk-maszk / Aktív terület kezelés** | Külön megadható, hogy minden rácsponton legyen-e lyuk (teljes vászon), vagy csak a mintával fedett részeken (+ állítható margó). |
| `REQ-APP-06` | `Must` | **Valós idejű 3D előnézet (Three.js)** | Interaktív Orbit/zoom/pan nézet az aktuális STL geometriáról, élő paraméterfrissítéssel (méret, vastagság, lyukméret, keret), plusz **„Hímzett előnézet” (Simulated 3D X-Stitches)** kapcsoló, ami valósághűen rávetíti a színes X-öltéseket a 3D modellre. |
| `REQ-APP-07` | `Should` | **Projekt mentés és betöltés** | A teljes projekt (minta, paletta, 3D paraméterek) mentése és visszatöltése lokális `.json` fájlba + előre beépített példa-sablonok (Templates/Presets) az azonnali kipróbáláshoz. |
| `REQ-APP-08` | `Could` | **Haladó szerkesztőeszközök** | Téglalap/kör/vonal eszköz, tükrözés/forgatás, felirat/pixel-betűtípus eszköz, félöltés (half-stitch) és kontúröltés (**Backstitch**) támogatás. |

---

## 5. Lépésről Lépésre PDF Útmutató Követelmények (`REQ-PDF`)

| ID | Prioritás | Követelmény neve | Részletes leírás |
| :--- | :---: | :--- | :--- |
| `REQ-PDF-01` | `Must` | **Fedlap & Műszaki Összefoglaló (1. oldal)** | Projekt címe, kész hímzett minta színes előnézete, fizikai méretek (mm), öltésszám, ajánlott 3D nyomtatási profil (0.4 mm nozzle, 0.2 mm layer height, infill/perimeters, PLA/PETG), ajánlott tűméret és szálvastagság. |
| `REQ-PDF-02` | `Must` | **Fonal Bevásárlólista & Színjelmagyarázat** | Táblázat minden használt színről: szimbólum, színminta, DMC kód, színnév, öltésszám, becsült fonalhossz (méterben, 20% ráhagyással) és szükséges motring (skein) mennyiség. |
| `REQ-PDF-03` | `Must` | **Nyomtatható Minta-térkép (Pattern Grid)** | 10×10-es kiemelt osztású, koordinátázott rács, középpont-jelölőkkel, egyértelmű, nagy kontrasztú szimbólumokkal (fekete-fehér nyomtatón is 100%-ban olvasható); opcionális színes + szimbólumos nézet; nagy mintáknál automatikus többoldalas bontás (A4 / US Letter). |
| `REQ-PDF-04` | `Must` | **Lépésről lépésre Hímzési Útmutató (Színenkénti fázisok)** | Minden színhez (vagy logikai szín-csoporthoz, legtöbb öltéstől vagy háttértől a körvonalak felé haladva) külön lépésoldal/szekció, amely kiemeli az adott lépésben hímzendő öltéseket és halványítja a többit, öltésszámmal és pipa-mezővel. |
| `REQ-PDF-05` | `Should` | **Kezdő Hímzési Alapok Szekció** | Rövid, sematikus illusztrált útmutató a 3D nyomtatott alapra történő hímzéshez (kezdés, soronkénti `/` majd `\` öltésirány, szálvégek eldolgozása, hátlap felpattintása). |

---

## 6. Nem-funkcionális, Technikai & Üzleti Követelmények (`REQ-NFR`, `REQ-BIZ`)

| ID | Prioritás | Követelmény neve | Részletes leírás |
| :--- | :---: | :--- | :--- |
| `REQ-NFR-01` | `Must` | **100% kliensoldali feldolgozás** | A képkonverzió, STL generálás és PDF készítés teljes egészében a felhasználó böngészőjében fut (nincs kötelező backend szerver, nulla szerver-oldali képtárolás, minimális üzemeltetési költség). |
| `REQ-NFR-02` | `Must` | **Teljesítmény** | 50×50-es (2500 öltéses) sablon STL generálása és 3D megjelenítése ≤ 3 másodperc alatt, az UI befagyása nélkül (**Web Worker** használata nehéz mesh-műveleteknél). |
| `REQ-NFR-03` | `Must` | **Kompatibilitás** | Modern asztali böngészők (Chrome, Edge, Firefox, Safari) támogatása; telepítés nélküli futás. |
| `REQ-NFR-04` | `Must` | **Nyelv & Nemzetköziség (i18n)** | Angol alapértelmezett felület és PDF a nemzetközi MakerWorld közönséghez (szerkezetileg előkészítve magyar és további nyelvekre, plusz metrikus mm + imperial inch / A4 + Letter támogatás). |
| `REQ-BIZ-01` | `Should` | **Backer Hozzáférési & Terjesztési Modell** | Tiszta elválasztás a publikus/korlátozott demó (kampány kipróbálhatósághoz) és a backer teljes verzió között (pl. letölthető offline self-contained csomag és/vagy hozzáférési kulcs + MakerWorldön letölthető kész 3MF/STL gyűjtemény). |
| `REQ-BIZ-02` | `Must` | **Jogi / Licenc megfelelés** | Saját, nyílt vagy megfelelően licencelt kódkönyvtárak (MIT/Apache-2.0/BSD), egyértelmű végfelhasználói (Personal vs. Commercial) licencfeltételek, és szerzői jogi figyelmeztetés a felhasználók által feltöltött képekhez. |

---

## 7. Ütemezési Javaslat (Fázisok) & Nyitott Döntési Pontok

### Ütemezési Fázisok

1. **Fázis 1 – MVP (MakerWorld Jelentkezéshez)**
   - Alap kép/SVG import
   - DMC kvantálás
   - Egyszerű mintaszerkesztő
   - 3D előnézet + virtuális hímzés
   - Manifold STL export (négyzet/kör/kulcstartó)
   - Alap lépésről lépésre PDF
   - 3–5 saját tervezésű és valóságban kinyomtatott/kihímzett minta

2. **Fázis 2 – Kampány Indulás (Core Release)**
   - SVG egyedi kontúr kivágás
   - Snap-fit hátlap + mágnesfészek
   - Projekt mentés/betöltés
   - Polírozott UI/UX
   - Teljes kampányoldal + videó/GIF csomag + 15–20 kész 3MF/STL minta

3. **Fázis 3 – Stretch Goals**
   - Többszínű AMS 3MF export
   - Moduláris csempézés (tiling)
   - Backstitch / szöveg eszköz
   - Plusz tematikus keret- és kiegészítő-csomagok (poháralátét-tartó, könyvjelző, táskadísz, falikép-állvány)

### Nyitott Döntési Pontok Áttekintésre
1. Melyik nyomtató(ko)n fogod tesztelni a fizikai prototípusokat (pl. Bambu Lab A1 / P1S / X1C / A1 mini, milyen fúvókával)?
2. A backerek webes hozzáférést (kulccsal/fiókkal), letölthető offline verziót, vagy mindkettőt kapják?
3. Van-e már MakerWorld profilod / korábbi feltöltött modelljeid a jelentkezéshez?
