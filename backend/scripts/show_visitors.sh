#!/usr/bin/env bash
# Narzędzie CLI do podglądu logów odwiedzin dla administratora matman
set -e

LIMIT="${1:-30}"
DB="/home/matman/gramps-data/visitors.sqlite"

if [ ! -f "$DB" ]; then
  echo "❌ Baza odwiedzających ($DB) nie istnieje!"
  exit 1
fi

python3 -c "
import sqlite3
import sys

db_path = '$DB'
limit = int('$LIMIT') if '$LIMIT'.isdigit() else 30

conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row
c = conn.cursor()

c.execute('SELECT COUNT(*) FROM visit_logs')
total = c.fetchone()[0]

c.execute('SELECT COUNT(DISTINCT ip) FROM visit_logs')
unique_ips = c.fetchone()[0]

c.execute(\"SELECT COUNT(*) FROM visit_logs WHERE date(created_at) = date('now', 'localtime')\")
today = c.fetchone()[0]

print('=' * 85)
print('  🌐 LOGI ODWIEDZAJĄCYCH (RODZINA JARZĄBÓW & ŁAGOWSKICH)')
print(f'  📊 Wszystkie wejścia: \033[1;32m{total}\033[0m | Dzisiejsze: \033[1;33m{today}\033[0m | Unikalne IP: \033[1;36m{unique_ips}\033[0m')
print('=' * 85)

query = 'SELECT * FROM visit_logs ORDER BY id DESC LIMIT ?'
c.execute(query, (limit,))
rows = c.fetchall()

if not rows:
    print('  Brak zarejestrowanych wejść.')
    sys.exit(0)

print(f\"{'CZAS':<20} | {'IP':<16} | {'TYP':<10} | {'PRZEGLĄDARKA':<14} | {'ŚCIEŻKA':<10} | {'INFO'}\")
print('-' * 85)

for r in rows:
    dt = r['created_at'] or 'b.d.'
    ip = r['ip'] or 'b.d.'
    dev = r['device_type'] or 'Komputer'
    br = r['browser'] or 'Inna'
    path = r['path'] or '/'
    is_admin = r['is_admin'] == 1

    admin_badge = ' \033[1;31m[ADMIN]\033[0m' if is_admin else ''
    dev_color = '\033[33m' if dev == 'Telefon' else ('\033[35m' if dev == 'Bot / Skrypt' else '\033[37m')
    ref = r['referer'] or ''
    ref_info = f' [Źródło: {ref}]' if ref else ''

    print(f\"{dt:<20} | \033[1m{ip:<16}\033[0m | {dev_color}{dev:<10}\033[0m | {br:<14} | \033[36m{path:<10}\033[0m |{admin_badge}{ref_info}\")

print('=' * 85)
print(f'Wyświetlono ostatnich {len(rows)} wpisów. Użycie: ./show_visitors.sh [liczba_wpisów]')
conn.close()
"
