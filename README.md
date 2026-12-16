# infinite-fusion-dex

Statyczna strona do podglądu fuzji z Pokémon Infinite Fusion (dex #1–501): typy, statystyki, BST, słabości, ruchy fuzji oraz asystent podpowiadający dobre fuzje.

Zakładki: **Kalkulator i ruchy** (ruchy z poziomu/TM/tutor/egg obu składników, STAB), **Asystent** (typ, ulubione Pokémony, rola, min BST → top 10 fuzji), **Wszystkie fuzje** (tabela z filtrami).

## Uruchomienie
```bash
python3 -m http.server 8000   # potem http://localhost:8000
```

## Dane
`python3 tools/build_data.py` pobiera dane z PokeAPI i zapisuje `data/pokemon.json`, `data/moves.json` (ruchy i learnsety z Black 2 / White 2) oraz `data/typechart.json`.

## Wzór fuzji
Głowa → HP, Sp. Atak, Sp. Obrona; ciało → Atak, Obrona, Szybkość. Statystyka dominująca = ⌊(2·dominujący + drugi) / 3⌋. Typ: pierwszy typ głowy + ostatni typ ciała (jeśli się powtarza, drugi typ ciała).

## TODO
- Zdolności, ewolucje, alternatywne formy
- Ocena asystenta jest heurystyką (statystyki, słabości, moc ruchów STAB, pokrycie typów) – do dostrojenia
- Zweryfikować wzór typów i listę Pokémonów z aktualną wersją gry
