import sqlite3
import json
import re
import os

MONTHS = {
    1: 'JAN', 2: 'FEB', 3: 'MAR', 4: 'APR',
    5: 'MAY', 6: 'JUN', 7: 'JUL', 8: 'AUG',
    9: 'SEP', 10: 'OCT', 11: 'NOV', 12: 'DEC'
}

def parse_gedcom_date(raw_date):
    if not raw_date:
        return None
    d = raw_date.strip()
    if not d:
        return None

    # Handle text qualifiers
    prefix = ""
    lower = d.lower()
    if lower.startswith("ok.") or lower.startswith("około") or lower.startswith("ok "):
        prefix = "ABT "
        d = re.sub(r'^(ok\.|około|ok)\s*', '', d, flags=re.I).strip()
    elif lower.startswith("przed"):
        prefix = "BEF "
        d = re.sub(r'^przed\s*', '', d, flags=re.I).strip()
    elif lower.startswith("po"):
        prefix = "AFT "
        d = re.sub(r'^po\s*', '', d, flags=re.I).strip()
    elif "xviii" in lower:
        return "ABT 1760"
    elif "xix" in lower:
        return "ABT 1810"

    # YYYY-MM-DD
    m = re.match(r'^(\d{4})-(\d{1,2})-(\d{1,2})$', d)
    if m:
        y, mon, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
        mon_str = MONTHS.get(mon, 'JAN')
        return f"{prefix}{day} {mon_str} {y}".strip()

    # DD.MM.YYYY or D.M.YYYY
    m = re.match(r'^(\d{1,2})\.(\d{1,2})\.(\d{4})$', d)
    if m:
        day, mon, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        mon_str = MONTHS.get(mon, 'JAN')
        return f"{prefix}{day} {mon_str} {y}".strip()

    # YYYY-MM
    m = re.match(r'^(\d{4})-(\d{1,2})$', d)
    if m:
        y, mon = int(m.group(1)), int(m.group(2))
        mon_str = MONTHS.get(mon, 'JAN')
        return f"{prefix}{mon_str} {y}".strip()

    # Just YYYY
    m = re.match(r'^(\d{4})$', d)
    if m:
        return f"{prefix}{m.group(1)}".strip()

    # If it contains a 4-digit year, extract and format
    m = re.search(r'\b(\d{4})\b', d)
    if m:
        return f"{prefix}{m.group(1)}".strip()

    return f"ABT {d}"

def convert_to_gedcom(db_path='/home/matman/jarzabdrzewosite/genealogy.db',
                      output_path='/home/matman/gramps-data/rod_jarzabow.ged',
                      base_dir='/home/matman/jarzabdrzewosite'):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()

    c.execute('SELECT * FROM people')
    people_rows = [dict(r) for r in c.fetchall()]

    c.execute('SELECT * FROM media_items')
    media_rows = [dict(r) for r in c.fetchall()]

    conn.close()

    # Group media by person_id
    media_by_person = {}
    for m in media_rows:
        pid = m.get('person_id')
        if pid:
            media_by_person.setdefault(pid, []).append(m)

    # Clean spouse_ids
    for p in people_rows:
        try:
            p['spouses'] = json.loads(p.get('spouse_ids') or '[]')
        except Exception:
            p['spouses'] = []

    people_map = {p['id']: p for p in people_rows}

    # Identify all families
    # A family can be identified by (father_id, mother_id) or (p1, p2)
    families = {} # fam_id -> {'husb': id, 'wife': id, 'children': [], 'marr_date': ''}
    fam_counter = 1

    person_famc = {} # pid -> fam_id
    person_fams = {} # pid -> list of fam_ids

    # 1. Group children by parents
    for p in people_rows:
        fid = p.get('father_id') or None
        mid = p.get('mother_id') or None
        if fid or mid:
            fam_key = f"{fid or 'NONE'}_{mid or 'NONE'}"
            if fam_key not in families:
                fam_id = f"F{fam_counter:04d}"
                fam_counter += 1
                families[fam_key] = {
                    'id': fam_id,
                    'husb': fid,
                    'wife': mid,
                    'children': [],
                    'marr_date': ''
                }
            families[fam_key]['children'].append(p['id'])
            person_famc[p['id']] = families[fam_key]['id']

    # 2. Add married couples without children
    for p in people_rows:
        pid = p['id']
        gender = p.get('gender')
        marr_date = p.get('marriage_date') or ''
        for sid in p.get('spouses', []):
            if sid not in people_map:
                continue
            s_gender = people_map[sid].get('gender')
            if gender == 'M' or s_gender == 'F':
                h, w = pid, sid
            else:
                h, w = sid, pid
            fam_key = f"{h}_{w}"
            if fam_key not in families:
                fam_id = f"F{fam_counter:04d}"
                fam_counter += 1
                families[fam_key] = {
                    'id': fam_id,
                    'husb': h,
                    'wife': w,
                    'children': [],
                    'marr_date': marr_date or people_map[sid].get('marriage_date') or ''
                }
            elif not families[fam_key]['marr_date']:
                families[fam_key]['marr_date'] = marr_date or people_map[sid].get('marriage_date') or ''

    # Record FAMS for each person
    for f in families.values():
        if f['husb']:
            person_fams.setdefault(f['husb'], []).append(f['id'])
        if f['wife']:
            person_fams.setdefault(f['wife'], []).append(f['id'])

    # Write GEDCOM file
    lines = []
    lines.append("0 HEAD")
    lines.append("1 SOUR RodJarzabowApp")
    lines.append("2 VERS 1.0")
    lines.append("2 NAME Genealogia Rodu Jarząbów i Łagowskich")
    lines.append("1 GEDC")
    lines.append("2 VERS 5.5.1")
    lines.append("2 FORM LINEAGE-LINKED")
    lines.append("1 CHAR UTF-8")

    # Individuals
    for p in people_rows:
        pid = p['id']
        indi_id = f"@I_{pid}@"
        lines.append(f"0 {indi_id} INDI")

        # Name
        first = p.get('first_name', '').strip()
        second = p.get('second_name', '').strip()
        third = p.get('third_name', '').strip()
        given_parts = [first, second, third]
        given_name = " ".join([gp for gp in given_parts if gp])
        surname = p.get('last_name', '').strip()
        maiden = p.get('maiden_name', '').strip()
        nickname = p.get('nickname', '').strip()

        # Primary name
        primary_surname = maiden if maiden else surname
        lines.append(f"1 NAME {given_name} /{primary_surname}/".strip())
        if given_name:
            lines.append(f"2 GIVN {given_name}")
        if primary_surname:
            lines.append(f"2 SURN {primary_surname}")
        if nickname:
            lines.append(f"2 NICK {nickname}")

        # If person is female and married with changed surname
        if maiden and surname and surname != maiden:
            lines.append(f"1 NAME {given_name} /{surname}/".strip())
            lines.append(f"2 TYPE married")
            lines.append(f"2 GIVN {given_name}")
            lines.append(f"2 SURN {surname}")

        # Sex
        sex = p.get('gender', 'U').upper()
        if sex not in ('M', 'F'):
            sex = 'U'
        lines.append(f"1 SEX {sex}")

        # Birth
        b_date = parse_gedcom_date(p.get('birth_date'))
        b_place = p.get('birth_place', '').strip()
        if b_date or b_place:
            lines.append("1 BIRT")
            if b_date:
                lines.append(f"2 DATE {b_date}")
            if b_place:
                lines.append(f"2 PLAC {b_place}")

        # Death
        d_date = parse_gedcom_date(p.get('death_date'))
        d_place = p.get('death_place', '').strip()
        if d_date or d_place:
            lines.append("1 DEAT")
            if d_date:
                lines.append(f"2 DATE {d_date}")
            if d_place:
                lines.append(f"2 PLAC {d_place}")

        # Residence
        residence = p.get('residence', '').strip()
        if residence:
            lines.append("1 RESI")
            lines.append(f"2 PLAC {residence}")

        # Occupation
        occupation = p.get('occupation', '').strip()
        if occupation:
            lines.append(f"1 OCCU {occupation}")

        # Bio
        bio = p.get('bio', '').strip()
        if bio:
            lines.append("1 NOTE Biografia:")
            for bio_line in bio.split('\n'):
                bio_line = bio_line.strip()
                if bio_line:
                    lines.append(f"2 CONT {bio_line}")

        # Trivia
        trivia = p.get('trivia', '').strip()
        if trivia:
            lines.append("1 NOTE Ciekawostki i kronika:")
            for triv_line in trivia.split('\n'):
                triv_line = triv_line.strip()
                if triv_line:
                    lines.append(f"2 CONT {triv_line}")

        # Profile photo / avatar
        photo_url = p.get('photo_url', '').strip()
        if photo_url:
            clean_rel = photo_url.lstrip('/')
            full_path = os.path.join(base_dir, clean_rel)
            if os.path.exists(full_path):
                lines.append("1 OBJE")
                lines.append(f"2 FILE {full_path}")
                lines.append("2 TITL Zdjęcie profilowe")
                lines.append("2 _PRIM Y")

        # Additional media items attached to this person
        person_media = media_by_person.get(pid, [])
        for m in person_media:
            m_url = m.get('file_url', '').strip()
            if m_url and m_url != photo_url:
                clean_rel = m_url.lstrip('/')
                full_path = os.path.join(base_dir, clean_rel)
                if os.path.exists(full_path):
                    lines.append("1 OBJE")
                    lines.append(f"2 FILE {full_path}")
                    title = m.get('title', '').strip()
                    if title:
                        lines.append(f"2 TITL {title}")
                    desc = m.get('description', '').strip()
                    if desc:
                        lines.append(f"2 NOTE {desc}")

        # Family links
        if pid in person_famc:
            lines.append(f"1 FAMC @{person_famc[pid]}@")
        for f_id in person_fams.get(pid, []):
            lines.append(f"1 FAMS @{f_id}@")

    # Families
    for f in families.values():
        fam_id = f"@{f['id']}@"
        lines.append(f"0 {fam_id} FAM")
        if f['husb']:
            lines.append(f"1 HUSB @I_{f['husb']}@")
        if f['wife']:
            lines.append(f"1 WIFE @I_{f['wife']}@")
        for cid in f['children']:
            lines.append(f"1 CHIL @I_{cid}@")
        m_date = parse_gedcom_date(f.get('marr_date'))
        if m_date:
            lines.append("1 MARR")
            lines.append(f"2 DATE {m_date}")

    lines.append("0 TRLR\n")

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as out:
        out.write("\n".join(lines))

    print(f"GEDCOM generated successfully at {output_path}!")
    print(f"People count: {len(people_rows)}")
    print(f"Families count: {len(families)}")
    print(f"Media items count: {len(media_rows)}")

if __name__ == '__main__':
    convert_to_gedcom()
