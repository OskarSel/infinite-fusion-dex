# infinite-fusion-dex

Statyczna strona do podglądu fuzji z Pokémon Infinite Fusion (dex #1–501, dane z gry): typy, statystyki, BST, słabości, ruchy fuzji oraz asystent podpowiadający dobre fuzje.

Zakładki: **Kalkulator i ruchy** (ruchy z poziomu/TM/tutor/egg obu składników, STAB), **Asystent** (typ, ulubione Pokémony, rola, min BST → top 10 fuzji), **Drużyna i zapisane** (ulubione fuzje, drużyna 6 slotów z analizą słabości/pokrycia i podpowiedzią uzupełnienia), **Wszystkie fuzje** (tabela z filtrami).

Kalkulator pokazuje też zdolności obu składników, porównanie z odwróconą fuzją i pozwala skopiować link do konkretnej fuzji (`#h=94&b=149`). **Najlepszy moveset** (4 ruchy: STAB, pokrycie typów, setup/regeneracja + zdolność, charakter i EV), **Pojedynek i porównanie** (porównanie dwóch fuzji, uproszczony kalkulator obrażeń z poziomami, wyszukiwarka kontr) oraz **wyszukiwarka najlepszego partnera** dla wybranego Pokémona w zakładce Asystent.

**Mass Fuse – Fusion Optimizer** (`massfuse.js`): wpisujesz swoje Pokémony (także kilka egzemplarzy, shiny, wklejanie listy), a agent ocenia wszystkie fuzje w obu orientacjach i dobiera rozłączne pary algorytmem maksymalnej wagi (dokładne DP po podzbiorach do 20 wolnych Pokémonów, heurystyka z lokalnym przeszukiwaniem powyżej) z uwzględnieniem synergii drużyny. 9 celów optymalizacji, blokady (Pokémon „bez fuzji”, zablokowana para), Double Shiny Only, Generate Alternative, aktywna szóstka + rezerwa, analiza zestawu, zapis/eksport buildów i dodawanie do Team Buildera. Wbudowany autotest algorytmu (przycisk na dole zakładki).

**Personalizuj fuzję**: poziom, charakter, zdolność, IV/EV (limit 510), własne ruchy (wyszukiwanie wśród ruchów fuzji lub wszystkich ruchów gry – przydatne przy TM z randomizera), przeliczone staty oraz **oceniacz** (0–100, ocena S–F, wskazówki). Build można zapisać albo dodać do drużyny i później edytować.

Każdą część fuzji można ewoluować lub cofnąć (przyciski „▲ Ewoluuj” / „▼ Cofnij” oraz lista całej linii ewolucyjnej, także gałęzie jak Ralts → Gardevoir/Gallade) – statystyki, typy, zdolności i ruchy przeliczają się od razu.

Ulubione i drużyna zapisują się w przeglądarce (localStorage).

## Uruchomienie
Najprościej: `python3 tools/make_offline.py` tworzy pojedynczy plik `infinite-fusion-dex-offline.html`, który otwierasz dwuklikiem. Albo uruchom `uruchom.bat` (Windows) / `uruchom.sh` (Linux, macOS).

```bash
python3 -m http.server 8000   # potem http://localhost:8000
```

## Dane
Dane są wyciągnięte z prawdziwych plików gry (repo `infinitefusion/infinitefusion-e18`, `Data/*.dat`), a wzory fuzji pochodzą z `Data/Scripts/048_Fusion/FusedSpecies.rb`. Numeracja Pokémonów jest numeracją gry (powyżej #251 różni się od krajowego Pokédexu).

`python3 -I tools/extract_game_data.py <ścieżka do gry>/Data` (wymaga `pip install rubymarshal` i sklonowanej gry) generuje `data/pokemon.json`, `data/moves.json`, `data/abilities.json` i `data/typechart.json`.

## Wzór fuzji (z kodu gry)
Głowa → HP, Sp. Atak, Sp. Obrona; ciało → Atak, Obrona, Szybkość. Stat = ⌊2·dominujący/3⌋ + ⌊drugi/3⌋. Typ 1 = typ 1 głowy (głowa Normal/Flying daje Flying), typ 2 = typ 2 ciała (a jeśli równy typowi 1 – typ 1 ciała). Zdolności: zwykłe = pierwsza zdolność ciała i głowy; dodatkowe sloty = druga i ukryta zdolność obu składników. Ruchy = listy ruchów ciała + głowy.

## TODO
- Alternatywne formy (Mega itp.), ewolucje powyżej dexa #501, ruchy z nowszych generacji
- Ocena asystenta jest heurystyką (statystyki, słabości, moc ruchów STAB, pokrycie typów) – do dostrojenia
- Zweryfikować wzór typów i listę Pokémonów z aktualną wersją gry

## Asystent ruchów uwzględnia zdolności
Najlepszy moveset jest liczony per zdolność (Technician, Iron Fist, Sheer Force, Reckless, Strong Jaw, Mega Launcher, Tough Claws, Skill Link, Adaptability, Aerilate/Pixilate/…, Hustle, Compound Eyes itd.) wg handlerów z gry. Zdolność można wybrać ręcznie lub zostawić „Auto”.
