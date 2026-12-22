# StitchForge 3D — MakerWorld Crowdfunding Stratégia & Kampánycsomag

Ez a dokumentum a **StitchForge 3D** projekt teljes, azonnal felhasználható MakerWorld Crowdfunding jelentkezési, kampányoldal-tervezési, árazási és promóciós csomagja. A stratégiai fejezetek magyarul készültek a belső döntéshozatalhoz, míg a **MakerWorld jelentkezési e-mail** és a **kampányoldal szövegezése** közvetlenül beilleszthető **angol** nyelven áll rendelkezésre.

---

## 1. Azonnal Küldhető Jelentkezési E-mail (`models@MakerWorld.com`)

> **Tipp küldés előtt:** A szögletes zárójelben lévő `[PLACEHOLDER]` részeket cseréld le a saját MakerWorld profilod linkjére, valamint a kinyomtatott és kihímzett prototípusokról készült fotók/videók linkjére.

**To:** `models@MakerWorld.com`  
**Subject:** `[Crowdfunding project application] StitchForge 3D - Custom 3D-Printable Cross-Stitch Template Generator & Pattern Studio`

```text
Hi MakerWorld Crowdfunding Team,

I am excited to apply for MakerWorld Crowdfunding with StitchForge 3D — a 100% browser-based, client-side 3D-printable cross-stitch template generator, pattern studio, and step-by-step PDF guide creator paired with a curated collection of ready-to-print 3MF/STL cross-stitch blanks and accessories.

Creator Profile:
- MakerWorld Profile: [INSERT YOUR MAKERWORLD PROFILE URL]
- Location / Focus: Functional 3D printing & hybrid DIY crafting (Bambu Lab ecosystem)

What is StitchForge 3D?
Millions of makers own 3D printers, and millions of crafters love cross-stitch, yet turning any image or SVG into a clean, needle-safe, 0.4 mm nozzle-friendly 3D-printable stitching board normally requires tedious manual CAD work. StitchForge 3D solves this in seconds:
1. Upload any PNG/JPG/WebP or SVG (or draw from scratch in the built-in pixel pattern editor).
2. Auto-quantize colors to real DMC floss codes using perceptual CIELAB Delta-E matching, with confetti cleanup and dithering controls.
3. Preview the live 3D model in Three.js — including a "Simulated 3D X-Stitches" toggle showing colored thread over the printed plate.
4. Export a watertight, 2-manifold binary STL optimized for 0.4 mm FDM nozzles (configurable 6/8/10/11 ct pitch, wall-thickness validation >= 0.8 mm, keyhole/keychain mounts, and snap-fit backing covers).
5. Generate a printable multi-page vector PDF guide with DMC thread shopping list, high-contrast pattern chart, beginner stitching guide, and color-by-color step phases.

Working MVP & Originality:
- The MVP is already built and running 100% client-side in React + TypeScript + Three.js + jsPDF (zero server dependency, zero user image uploads to external servers).
- All included demo patterns, 3MF/STL models, and sample photos are 100% original, copyright-free designs created specifically for this campaign (no AI-slop models, no trademarked IP).
- Digital-only rewards: STL/3MF template packs, StitchForge 3D app access, PDF stitching guides, and a limited Commercial License for selling finished physical prints/stitched pieces.

Visual Proof & Links:
- Live Workflow Demo Video / GIF (Image -> Studio -> Bambu Lab Print -> Hand-Stitched Piece): [INSERT UNLISTED YOUTUBE / GOOGLE DRIVE LINK]
- Physical Print & Hand-Stitched Test Photos (Bambu Lab A1 / P1S / X1C, 0.4 mm nozzle): [INSERT IMGUR / GOOGLE DRIVE ALBUM LINK]
- Interactive MVP Preview (optional reviewer access): [INSERT PREVIEW URL OR DEMO VIDEO LINK]

Proposed Timeline:
- Weeks 1-2 post-approval: Final campaign media polish, 4 physical print stress-tests, and backer early-access preview.
- Campaign Duration: 30 days on MakerWorld Crowdfunding.
- Fulfillment: Within 7 days of campaign close (all core STL/3MF files, PDF guides, and StitchForge 3D app package delivered digitally).

Thank you for reviewing my application. I would love to bring this bridge between 3D printing and textile crafting to the MakerWorld community!

Best regards,
[YOUR NAME]
[YOUR MAKERWORLD HANDLE]
[CONTACT EMAIL]
```

---

## 2. Kampányoldal Tervrajz (Campaign Page Blueprint — MakerWorld Guidelines 1–8)

### 2.1 Meggyőző Történet (Story)

#### Magyar stratégiai összefoglaló
A történet íve három pillérre épül:
1. **A probléma:** A hagyományos Aida vászonhoz hímzőráma (hoop) kell, nem áll meg magától a polcon, és nem lehet belőle merev kulcstartót, poháralátétet vagy mágneses táblát készíteni — miközben CAD-ben több száz egyforma lyukat kézzel kiosztani lassú és hibaveszélyes.
2. **A megoldás (StitchForge 3D):** Egy kattintásos, böngészőben futó stúdió, amely a képedből egyszerre gyárt **hibamentes (watertight) 3D modellt** és **nyomtatható DMC hímzési kézikönyvet**.
3. **A közös alkotás élménye:** A 3D nyomtató adja a precíz, színes műanyag vázat; a hímzőfonal adja a puha, meleg textúrát — tökéletes közös családi vagy ajándékkészítő projekt.

#### Ready-to-Paste English Campaign Copy
```markdown
## Where 3D Printing Meets Tactile Textile Art

Have you ever wanted to turn pixel art, a family pet silhouette, a custom coaster, or a handmade gift into something that feels both **precision-engineered** and **warmly handmade**?

Traditional cross-stitch fabric is floppy, needs a wooden hoop, and takes careful framing. Meanwhile, pure 3D prints look great on a desk, but they rarely have the soft, cozy texture of real cotton embroidery floss.

**StitchForge 3D** bridges both worlds in one seamless studio.

### How It Works in 4 Simple Steps
1. **Import or Draw:** Drop in any PNG, JPG, or SVG, or sketch pixel-by-pixel inside the built-in Pattern Editor.
2. **Match Real DMC Floss:** Our CIELAB perceptual color engine maps your artwork to authentic **DMC embroidery thread codes**, trims stray single-pixel noise, and lets you preview **simulated 3D X-stitches** right on the virtual plate.
3. **Export Print-Ready 3D Geometry:** Download a watertight, manifold STL (or curated 3MF plates) engineered specifically for **0.4 mm FDM nozzles** — complete with automatic minimum wall-thickness checks (>= 0.8 mm), keychain loops, wall-mount holes, and snap-fit backing covers.
4. **Print, Stitch & Gift:** Slice on Bambu Studio in minutes with zero supports, print your rigid stitching canvas, and follow the auto-generated **Step-by-Step PDF Stitching Guide** (with shopping list, B&W-friendly symbol chart, and color-phase checklists).

Whether you are a Bambu Lab maker looking for a relaxing screen-free evening craft, or a stitcher ready to unlock custom shapes, coasters, bookmarks, and ornaments — **StitchForge 3D puts an infinite cross-stitch factory on your build plate.**
```

---

### 2.2 Vizuális Anyagok Shot List (High-Quality Visuals)

| Sorszám | Anyag típusa | Mit kell mutatnia? | Technikai / Kompozíciós tipp |
| :--- | :--- | :--- | :--- |
| **V1** | **Hero Cover Render & Fotó** | Főoldali borítókép: középen egy frissen kinyomtatott + félig kihímzett Bambu filament kulcstartó/poháralátét, mellette tompa hímzőtű és színes DMC motringok, háttérben a StitchForge 3D alkalmazás képernyője. | 16:9 vagy 3:2 arány, lágy természetes fény, tiszta márkanév-felirat („StitchForge 3D”). |
| **V2** | **Hero Fotórács (4-es kollázs)** | 4 kész, kézzel kihímzett fizikai tárgy: (1) Botanikus poháralátét, (2) Pixel-cica kulcstartó, (3) Geometrikus könyvjelző, (4) Mini fali/asztali dísz állványon. | Minden fotón látszódjon a szép egyenletes `X` öltés és a tiszta 3D nyomtatott perem. |
| **V3** | **360° Turntable GIF** | Egy kész darab lassú forgatása: elölről a színes hímzés, oldalról az 1.6 mm-es lapvastagság, hátulról a tiszta/snap-fit hátlap. | 5–7 mp, végtelenített loop, fehér vagy meleg fa háttér. |
| **V4** | **4-Lépéses Folyamat Videó (45–60 mp)** | **1. Kép/SVG feltöltés → 2. StitchForge Stúdió (3D X-öltés előnézet + STL/PDF export) → 3. Bambu Lab A1/P1S nyomtatás timelapse → 4. Kézi hímzés és kész tárgy átadása.** | Gyors vágások, feliratozott lépések (hang nélkül is érthető legyen). |
| **V5** | **PDF & Slicer Képernyőfotók** | (a) Bambu Studio előnézet (zero warnings, 0 supports), (b) Generált PDF 1. oldal + Szín-fázis oldal közelről. | Bizonyítja a mérnöki igényességet (`0.4 mm nozzle`, `>= 0.8 mm wall`). |

---

### 2.3 Műszaki Specifikációk & Nyomtatási Kompatibilitási Táblázat

| Paraméter | Érték / Támogatott tartomány | Megjegyzés / Ajánlás |
| :--- | :--- | :--- |
| **Ajánlott fúvóka (Nozzle)** | **0.4 mm** (0.2 mm finom részletekhez is támogatott) | 2–3 Arachne falperiméter a lyukak között |
| **Rétegmagasság (Layer Height)** | **0.20 mm** (0.16 mm simább élekhez) | Nincs szükség támaszra (No Supports) |
| **Rácsosztás (Count / Pitch)** | **6 ct** (~4.2 mm), **8 ct** (~3.2 mm), **10 ct** (~2.54 mm), **11 ct** (~2.3 mm) + egyedi mm | 6–8 ct kezdőknek/vastagabb fonalhoz; 10–11 ct részletgazdag mintákhoz |
| **Lyukátmérő** | **1.1 – 1.8 mm** (állítható) | #20–#26 tompa gobelin/hímzőtűhöz optimalizálva |
| **Minimális falvastagság** | **>= 0.8 mm** (ajánlott >= 1.0 mm) | Valós idejű automatikus figyelmeztetés az appban |
| **Alaplap vastagság** | **1.0 – 3.0 mm** (alapértelmezett **1.6 mm**) | Elég merev feszítés nélkül, de a tű kényelmesen átér |
| **Anyagkompatibilitás** | **PLA, PLA Matte, PETG** | A PLA Matte kiemeli a pamut fonal kontrasztját |
| **Nyomtatókompatibilitás** | **Bambu Lab A1 mini** (180x180 mm), **A1 / P1S / X1C** (256x256 mm), bármely FDM nyomtató | Élő ágyméret-ellenőrzés export előtt |
| **Export formátumok** | **Watertight Binary STL**, **Multi-page Vector PDF**, **Project JSON** | 100% kliensoldali generálás a böngészőben |

---

### 2.4 Kockázatok és Megoldások (Risks & Challenges) + GYIK (FAQ)

#### Risks & Challenges (English Draft)
> - **Print tolerances across different filaments & printers:** Minor over-extrusion can shrink small stitching holes by 0.1–0.2 mm. **Mitigation:** StitchForge 3D enforces safe >= 0.8 mm wall minimums, allows per-millimeter hole diameter tuning, and includes a quick 5-minute 4x4 tolerance test swatch with every starter pack.
> - **Browser performance on large patterns:** Generating thousands of boolean holes can stall a browser tab. **Mitigation:** Our geometry engine runs with strict manifold mesh construction and lightweight client-side buffers, keeping typical 50x50 plates under 3 seconds.
> - **Software updates & compatibility:** Modern desktop browsers (Chrome, Edge, Firefox, Safari) are supported out of the box without installation, and backers also receive a self-contained offline-friendly package archive.

#### Gyakori Kérdések — FAQ (English Draft)
1. **Are there any physical items shipped?**  
   **No.** All rewards in this campaign are **100% digital** (STL/3MF models, StitchForge 3D web application access/archive, and printable PDF guides). Zero shipping fees, zero customs delays.
2. **Are the demo patterns copyright-safe?**  
   **Yes.** Every included template, icon, and stitch chart is 100% original artwork created by us. We do not use AI-slop dumps or copyrighted/trademarked characters.
3. **Do I need an AMS or multi-color printer?**  
   **No!** Any single-extruder 0.4 mm printer (like Bambu Lab A1 mini or A1) prints the base plate cleanly in one color — all the vibrant color comes from the embroidery floss you stitch by hand! (Multi-color AMS frames are planned as a Stretch Goal.)
4. **Can I use my own photos or SVGs?**  
   **Yes!** Everything processes locally in your browser — your personal photos never leave your device.
5. **What does the Commercial License cover?**  
   It grants a lifetime license to print, stitch, and sell **finished physical items** (printed blanks or completed stitched pieces) generated with StitchForge 3D. Redistributing, reselling, or sharing the StitchForge 3D software or digital STL/PDF packs themselves is strictly prohibited.

---

## 3. Jutalom-Szintek (Pledge Tiers) & Stretch Goals (USD)

### 3.1 Pledge Tiers Mátrix

| Szint | Tier neve | Kampány ár | Early Bird / Limit | Tartalom |
| :--- | :--- | :---: | :---: | :--- |
| **Tier 1** | **Supporter** | **$5** | Korlátlan | Név szerinti backer elismerés + **2 kezdő STL/3MF sablon** (kulcstartó + poháralátét) + hozzájuk tartozó lépésről lépésre **PDF útmutató**. |
| **Tier 2** | **Core Maker** | **$19** | Korlátlan | **Teljes StitchForge 3D App hozzáférés** (korlátlan STL + PDF export) + **10 kurált, tesztelt 3MF/STL sablon** + teljes DMC PDF útmutatók. |
| **Tier 3** | **All-in-One Studio** | **$35** | **Early Bird: $29** *(első 72 óra / 100 fő)* | **Teljes StitchForge 3D App** + **25 exkluzív 3MF/STL sablon** + **Snap-fit hátlap takaró & asztali állvány csomag** + minden kampány Stretch Goal + **jövőbeli verziófrissítések**. |
| **Tier 4** | **Commercial License** | **$79** | **Limitált: max. 50 backer** | Minden, ami az All-in-One Studio csomagban benne van + **élethosszig tartó kereskedelmi jog** a StitchForge 3D-vel készített **fizikai 3D-nyomtatott és kihímzett termékek** értékesítésére *(a szoftver és digitális fájlok továbbértékesítése/megosztása tilos)*. |

### 3.2 Late Pledge Stratégia
- A kampány lezárása után a **Late Pledge** **+20–25% felárral** indul:
  - Core Maker (Late): **$24**
  - All-in-One Studio (Late): **$44**
  - Commercial License (Late, ha maradt hely): **$99**
- Ez erős sürgősségi ösztönzőt ad az élő kampány alatti támogatásra.

### 3.3 Stretch Goals (Mérföldkövek)

| Célösszeg | Stretch Goal neve | Funkcionális / Tartalmi bővítés (összhangban a `REQUIREMENTS.md`-vel) |
| :---: | :--- | :--- |
| **$1,500** | **Custom SVG Contour Cutout** | Feltöltött SVG vagy átlátszó PNG sziluettjét követő, állítható margójú (offset) egyedi 3D alaplap-kivágás (`REQ-3D-07`). |
| **$3,000** | **Snap-Fit Backing & Magnet Pockets** | Parametrikus rápattintható hátlap takaró a fonalvégek elrejtéséhez + hátoldali mágnesfészek (`6x2 mm` / `8x2 mm`) hűtőmágnesekhez (`REQ-3D-08`). |
| **$5,000** | **AMS Multicolor 3MF Export & Tiling** | Külön színes keret/alaplap 3MF-ben Bambu AMS-hez, valamint nagy minták összepattintható moduláris csempékre bontása (`REQ-3D-09`). |
| **$8,000** | **Backstitch & Pixel Text Studio** | Haladó szerkesztőeszközök: kontúröltés (**Backstitch**), félöltés (half-stitch) és beépített pixel-betűtípus eszköz nevekhez/feliratokhoz (`REQ-APP-08`). |

---

## 4. Kampány Előtti Fizikai Teszt & Közösségi Promóciós Checklist

### 4.1 Fizikai Nyomtatási & Hímzési Teszt Checklist (4 Starter Sablon)
Mielőtt a jelentkezési e-mail vagy a kampány elindul, az alábbi **4 saját tervezésű sablont** kötelező kinyomtatni és kézzel kihímezni (ajánlott nyomtató: Bambu Lab A1 mini / A1 / P1S / X1C, `0.4 mm` nozzle, `0.20 mm` layer height):

1. **Starter 1 — Botanikus Poháralátét (8 ct / 3.2 mm pitch, kerek vagy lekerekített négyzet)**
   - [ ] Falvastagság ellenőrzése (>= 1.0 mm a lyukak között, nulla hézag/átvilágítás a periméterek közt).
   - [ ] #22 tompa hímzőtű simán áthalad 3–4 szál DMC fonallal akadály nélkül.
   - [ ] Fonal-rojtolódási teszt: 20 áthúzás után sincs szálkásodás vagy elvágott szál a lyuk élein.
   - [ ] Kihímzett állapotban teljesen sík marad (nem hajlik meg).
2. **Starter 2 — Pixel-Cica / Szív Kulcstartó (10 ct / 2.54 mm pitch, keychain loop)**
   - [ ] Kulcstartó-fül teherbírási teszt (legalább 3 falperiméter, nem törik le húzásra).
   - [ ] #24 tű és 2–3 szál fonal kényelmesen elfér a 10 ct lyukakban.
   - [ ] Teljes kihímzés után a hátoldali szálvezetés rendezett és fotózható.
3. **Starter 3 — Geometrikus Könyvjelző (11 ct / 2.3 mm pitch, 1.2 mm lapvastagság)**
   - [ ] Elég vékony ahhoz, hogy könyvbe tehető legyen, de nem törik el hajlításra.
   - [ ] A finom 11 ct lyukak nem olvadnak össze `0.4 mm` fúvókával sem.
4. **Starter 4 — Mini Fali / Asztali Dekoráció (6 ct / 4.2 mm pitch, akasztólyukkal)**
   - [ ] Vastag 4–6 szálas hímzés tesztje #20/#22 tűvel (gyors, kezdőbarát projekt).
   - [ ] Minden kész darabról legalább 3 nagy felbontású fotó készült (elölnézet, közeli makró az öltésekről, hátoldal).

### 4.2 Közösségi Promóciós Ütemterv (Promotion Roadmap)

- **T-14 – T-7 nap (Előzetes felvezetés / Teaser):**
  - MakerWorld fórum & Creator profil frissítése a közelgő projekttel, „Coming Soon” előnézeti képek.
  - Reddit posztok (értékteremtő „Show & Tell” stílusban, nem direkt spam): `r/3Dprinting`, `r/BambuLab`, `r/CrossStitch`, `r/functionalprint`.
  - Rövid 15–30 mp-es timelapse videók (**Instagram Reels / TikTok / YouTube Shorts**): *„I 3D printed a cross-stitch board and stitched it by hand”*.
- **T-3 – T-1 nap (Influencer & VIP elérés):**
  - 5–8 közepes méretű 3D nyomtatós és kézműves YouTuber / TikToker megkeresése ingyenes előzetes demóval + 2 kész 3MF mintával, hogy a kampány napján jelenhessen meg a tesztjük.
- **Indulás napja (Launch Day):**
  - Early Bird ($29 All-in-One) és limitált Commercial License (50 db) kommunikálása azonnali linkekkel.
  - Interaktív élő MVP demó link kiemelése, hogy mindenki kipróbálhassa saját képpel a vásárlás előtt.
- **Kampány közbeni Backer Update ritmus:**
  - **1. hét:** 100% finanszírozási cél elérése / első Stretch Goal bemutatása.
  - **2. hét:** Közösségi szavazás egy bónusz kampány-exkluzív keretformáról (pl. macskafej vagy hatszög poháralátét).
  - **3. hét:** Fejlesztési videó-update a következő Stretch Goalról + tippek a fonalválasztáshoz.
  - **4. hét (Last 48 Hours):** Utolsó felhívás az Early Bird / Commercial helyekre és a Late Pledge előtti kampányzárásra.

### 4.3 Kampány Utáni Metrikák Követése (Post-Campaign Metrics Tracking)

| Metrika | Cél / Mit mérünk? | Eszköz / Adatforrás |
| :--- | :--- | :--- |
| **Összesített bevétel & Backer szám** | Finanszírozási ráta, átlagos kosárérték (ARPU), Tier megoszlás (Core vs. All-in-One vs. Commercial) | MakerWorld Crowdfunding Dashboard |
| **Konverziós források** | Melyik csatorna hozta a legtöbb támogatót (MakerWorld organikus vs. Reddit vs. Reels/TikTok vs. influenszer) | UTM linkek / egyedi hivatkozási linkek |
| **MVP Demó → Backer arány** | Hányan exportáltak tesztmintát és léptek tovább a támogatásra | Anonim kliensoldali számláló / kampányoldal CTA kattintás |
| **Backer elégedettségi felmérés** | Legkeresettebb sablonformák, nyomtató-típusok (A1 mini vs. P1S), igényelt új funkciók | Kampányzáró Google Form / MakerWorld Update kommentek |
