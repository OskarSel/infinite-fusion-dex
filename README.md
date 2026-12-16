# infinite-fusion-dex

Statyczna strona do podglądu fuzji z Pokémon Infinite Fusion: typy, statystyki i BST każdej fuzji (dex #1–501).

## Uruchomienie
```bash
python3 -m http.server 8000   # potem http://localhost:8000
```

## Dane
`python3 tools/build_data.py` pobiera bazowe statystyki z PokeAPI i zapisuje `data/pokemon.json`.

## Wzór fuzji
Głowa → HP, Sp. Atak, Sp. Obrona; ciało → Atak, Obrona, Szybkość. Statystyka dominująca = ⌊(2·dominujący + drugi) / 3⌋. Typ: pierwszy typ głowy + ostatni typ ciała (jeśli się powtarza, drugi typ ciała).

## TODO
- Sprite'y fuzji, zdolności, ewolucje, alternatywne formy
- Zweryfikować wzór typów i listę Pokémonów z aktualną wersją gry
