"""Build bank.sqlite: a made-up retail bank for the demo.

Twelve linked tables with real processes in them (loan applications, account opening,
identity checks, complaints, repayments), rules the data always follows, and free-text
notes that name people, places, products and events. Every name is invented.

    python sample_data/make_bank.py            # writes sample_data/bank.sqlite
"""

from __future__ import annotations

import random
import sqlite3
import sys
from datetime import datetime, timedelta
from pathlib import Path

SEED = 42
CUSTOMERS = 52_000   # about 19 rows per customer: ~1M rows in all
OUT = Path(__file__).with_name("bank.sqlite")

REGIONS = {"North": ["Ashford", "Kelby", "Marrow Point"], "South": ["Dunmore", "Portlyn", "Velden"],
           "East": ["Corrin Bay", "Hallow", "Easton Vale"], "West": ["Brightwater", "Fenwick", "Larkspur"]}
PRODUCTS = [  # code, name, family, base rate, monthly fee
    ("CHK-STD", "Everyday Checking", "deposit", 0.0, 5.0),
    ("CHK-PRM", "Premier Checking", "deposit", 0.5, 15.0),
    ("SAV-STD", "Growth Savings", "deposit", 3.1, 0.0),
    ("SAV-YTH", "Youth Saver", "deposit", 3.6, 0.0),
    ("LN-PER", "Personal Loan", "loan", 9.5, 0.0),
    ("LN-AUTO", "Auto Loan", "loan", 6.9, 0.0),
    ("LN-HOME", "Home Improvement Loan", "loan", 7.8, 0.0),
    ("LN-SME", "Small Business Loan", "loan", 8.4, 0.0),
]
GRADE_ADD = {"A": 0.0, "B": 1.5, "C": 3.25, "D": 5.5}
CARD_FEES = {"Debit Classic": 0.0, "Debit Plus": 12.0, "Credit Silver": 45.0, "Credit Gold": 95.0}
COMPLAINT_TEAMS = {"card fraud": "Fraud Operations", "fees and charges": "Customer Care",
                   "loan servicing": "Lending Operations", "mobile app": "Digital Banking",
                   "branch service": "Branch Network", "payment delay": "Payments"}
FIRST = ["Amara", "Bilal", "Chen", "Dalia", "Elias", "Farah", "Gabriel", "Hana", "Idris", "Jonas", "Kiran",
         "Leila", "Mateo", "Nadia", "Omar", "Priya", "Quinn", "Rosa", "Samir", "Tara", "Umar", "Vera",
         "Wen", "Yusuf", "Zara", "Noor", "Ilse", "Ravi", "Sofia", "Tomas"]
LAST = ["Adler", "Brandt", "Castell", "Dorsey", "Ellery", "Faulk", "Garrow", "Hale", "Imbert", "Jarvis",
        "Keane", "Lisle", "Marsh", "Norwood", "Orrin", "Pryce", "Quill", "Rowan", "Sable", "Thorne",
        "Upton", "Vance", "Whitlock", "Yardley", "Zeller"]
MERCHANTS = ["Lumen Grocers", "Copperline Fuel", "Northgate Electronics", "Bluefin Travel", "Orchard Pharmacy",
             "Quayside Furniture", "Silverleaf Telecom", "Harbor Streaming", "Pinecrest Hardware"]
EMPLOYERS = ["Cobalt Logistics", "Meadow Health Trust", "Ironbridge Construction", "Ashford City Council",
             "Tidewater Foods", "Kestrel Software", "Velden Port Authority", "Brightwater Schools"]

T0 = datetime(2023, 1, 2, 9, 0)


def ts(d: datetime) -> str:
    return d.strftime("%Y-%m-%d %H:%M:%S")


def ddl(con: sqlite3.Connection) -> None:
    con.executescript("""
    PRAGMA foreign_keys = ON;
    CREATE TABLE branches (
        branch_id INTEGER PRIMARY KEY, branch_name TEXT NOT NULL UNIQUE, city TEXT NOT NULL,
        region TEXT NOT NULL, opened_on DATE NOT NULL);
    CREATE TABLE employees (
        employee_id INTEGER PRIMARY KEY, full_name TEXT NOT NULL, role TEXT NOT NULL,
        branch_id INTEGER NOT NULL REFERENCES branches(branch_id), hired_on DATE NOT NULL);
    CREATE TABLE products (
        product_code TEXT PRIMARY KEY, product_name TEXT NOT NULL UNIQUE, product_family TEXT NOT NULL,
        base_rate REAL NOT NULL CHECK (base_rate >= 0), monthly_fee REAL NOT NULL CHECK (monthly_fee >= 0));
    CREATE TABLE customers (
        customer_id INTEGER PRIMARY KEY, full_name TEXT NOT NULL, date_of_birth DATE NOT NULL,
        segment TEXT NOT NULL, employer TEXT, annual_income REAL NOT NULL CHECK (annual_income > 0),
        home_branch_id INTEGER NOT NULL REFERENCES branches(branch_id), joined_at TIMESTAMP NOT NULL);
    CREATE TABLE identity_checks (
        check_id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(customer_id),
        check_type TEXT NOT NULL, submitted_at TIMESTAMP NOT NULL, completed_at TIMESTAMP,
        result TEXT NOT NULL, reviewer_id INTEGER REFERENCES employees(employee_id), reviewer_notes TEXT);
    CREATE TABLE accounts (
        account_id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(customer_id),
        product_code TEXT NOT NULL REFERENCES products(product_code), opened_at TIMESTAMP NOT NULL,
        first_deposit_at TIMESTAMP, closed_at TIMESTAMP, status TEXT NOT NULL,
        opening_balance REAL NOT NULL CHECK (opening_balance >= 0));
    CREATE TABLE cards (
        card_id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(account_id),
        card_type TEXT NOT NULL, annual_fee REAL NOT NULL, issued_at TIMESTAMP NOT NULL,
        activated_at TIMESTAMP, blocked_at TIMESTAMP, status TEXT NOT NULL);
    CREATE TABLE loan_applications (
        application_id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(customer_id),
        product_code TEXT NOT NULL REFERENCES products(product_code), branch_id INTEGER NOT NULL
        REFERENCES branches(branch_id), requested_amount REAL NOT NULL CHECK (requested_amount > 0),
        term_months INTEGER NOT NULL, credit_grade TEXT NOT NULL, submitted_at TIMESTAMP NOT NULL,
        final_status TEXT NOT NULL, purpose_statement TEXT);
    CREATE TABLE application_events (
        event_id INTEGER PRIMARY KEY, application_id INTEGER NOT NULL
        REFERENCES loan_applications(application_id), event_type TEXT NOT NULL, event_at TIMESTAMP NOT NULL,
        employee_id INTEGER REFERENCES employees(employee_id), note TEXT);
    CREATE TABLE loans (
        loan_id INTEGER PRIMARY KEY, application_id INTEGER NOT NULL UNIQUE
        REFERENCES loan_applications(application_id), principal REAL NOT NULL CHECK (principal > 0),
        interest_rate REAL NOT NULL, term_months INTEGER NOT NULL, monthly_installment REAL NOT NULL,
        disbursed_at TIMESTAMP NOT NULL, closed_at TIMESTAMP, loan_status TEXT NOT NULL);
    CREATE TABLE repayments (
        repayment_id INTEGER PRIMARY KEY, loan_id INTEGER NOT NULL REFERENCES loans(loan_id),
        installment_no INTEGER NOT NULL, due_date DATE NOT NULL, paid_at TIMESTAMP,
        amount_due REAL NOT NULL, amount_paid REAL NOT NULL, days_late INTEGER NOT NULL,
        UNIQUE (loan_id, installment_no));
    CREATE TABLE complaints (
        complaint_id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(customer_id),
        account_id INTEGER REFERENCES accounts(account_id), channel TEXT NOT NULL, category TEXT NOT NULL,
        owning_team TEXT NOT NULL, opened_at TIMESTAMP NOT NULL, acknowledged_at TIMESTAMP,
        escalated_at TIMESTAMP, resolved_at TIMESTAMP, outcome TEXT, description TEXT NOT NULL);
    """)


def build(path: Path) -> dict:
    rnd = random.Random(SEED)
    path.unlink(missing_ok=True)
    con = sqlite3.connect(path)
    con.execute("PRAGMA journal_mode = OFF")
    con.execute("PRAGMA synchronous = OFF")
    ddl(con)
    q = con.execute

    # branches, staff, products
    branches, bid = [], 0
    for region, cities in REGIONS.items():
        for city in cities:
            bid += 1
            branches.append((bid, f"{city} {'Main' if bid % 2 else 'High Street'}", city, region))
            q("INSERT INTO branches VALUES (?,?,?,?,?)",
              (bid, branches[-1][1], city, region, f"20{rnd.randint(5, 18):02d}-0{rnd.randint(1, 9)}-15"))
    city_of = {b[0]: b[2] for b in branches}
    roles = ["Loan Officer", "Underwriter", "Compliance Analyst", "Customer Advisor", "Branch Manager"]
    staff = {r: [] for r in roles}
    eid = 0
    for b in branches:
        for r in roles:
            for _ in range(2 if r in ("Loan Officer", "Customer Advisor") else 1):
                eid += 1
                name = f"{rnd.choice(FIRST)} {rnd.choice(LAST)}"
                staff[r].append((eid, name, b[0]))
                q("INSERT INTO employees VALUES (?,?,?,?,?)",
                  (eid, name, r, b[0], f"20{rnd.randint(10, 22)}-0{rnd.randint(1, 9)}-01"))
    con.executemany("INSERT INTO products VALUES (?,?,?,?,?)", PRODUCTS)
    prod = {p[0]: p for p in PRODUCTS}
    deposit_codes = [p[0] for p in PRODUCTS if p[2] == "deposit"]
    loan_codes = [p[0] for p in PRODUCTS if p[2] == "loan"]

    def person(role, branch):
        local = [s for s in staff[role] if s[2] == branch]
        return rnd.choice(local or staff[role])

    # customers
    customers = []
    for cid in range(1, CUSTOMERS + 1):
        branch = rnd.choice(branches)[0]
        joined = T0 + timedelta(days=rnd.randint(0, 540), hours=rnd.randint(0, 8), minutes=rnd.randint(0, 59))
        seg = rnd.choices(["retail", "premier", "small business", "student"], [60, 15, 15, 10])[0]
        income = round(rnd.uniform(18000, 240000 if seg != "student" else 30000), -2)
        name = f"{rnd.choice(FIRST)} {rnd.choice(LAST)}"
        customers.append((cid, name, branch, joined, seg))
        q("INSERT INTO customers VALUES (?,?,?,?,?,?,?,?)",
          (cid, name, f"19{rnd.randint(50, 99 if seg != 'student' else 99)}-{rnd.randint(1, 12):02d}-"
           f"{rnd.randint(1, 28):02d}" if seg != "student" else f"200{rnd.randint(1, 6)}-0{rnd.randint(1, 9)}-11",
           seg, rnd.choice(EMPLOYERS) if seg in ("retail", "premier") else None, income, branch, ts(joined)))

    # identity checks: document check, then address check, sometimes a manual review and a resubmission
    chk = 0
    kyc_done = {}
    for cid, name, branch, joined, seg in customers:
        t = joined + timedelta(minutes=rnd.randint(5, 90))
        steps = ["document verification", "address verification"]
        if rnd.random() < 0.22:
            steps.append("sanctions screening review")
        for st in steps:
            chk += 1
            slow = st == "sanctions screening review"
            done = t + timedelta(hours=rnd.uniform(30, 160) if slow else rnd.uniform(0.2, 20))
            result = "passed"
            notes = None
            rv = person("Compliance Analyst", branch)
            if st == "document verification" and rnd.random() < 0.12:
                result = "resubmission required"
                notes = (f"{name}'s passport scan from the {city_of[branch]} branch was blurred; asked the "
                         f"customer to upload it again through the mobile app on {done:%d %B %Y}.")
            elif slow:
                notes = (f"Name {name} partially matched a sanctions list entry. {rv[1]} compared date of birth "
                         f"and nationality and cleared the match on {done:%d %B %Y}; no further action.")
            q("INSERT INTO identity_checks VALUES (?,?,?,?,?,?,?,?)",
              (chk, cid, st, ts(t), ts(done), result, rv[0], notes))
            if result == "resubmission required":
                chk += 1
                t2 = done + timedelta(hours=rnd.uniform(6, 72))
                d2 = t2 + timedelta(hours=rnd.uniform(0.5, 12))
                q("INSERT INTO identity_checks VALUES (?,?,?,?,?,?,?,?)",
                  (chk, cid, st, ts(t2), ts(d2), "passed", rv[0],
                   f"Second upload received from {name}; document is clear and matches the application."))
                done = d2
            t = done + timedelta(minutes=rnd.randint(1, 30))
        kyc_done[cid] = t

    # accounts and cards
    aid = cardid = 0
    accounts = []
    for cid, name, branch, joined, seg in customers:
        for k in range(rnd.choices([1, 2, 3], [55, 35, 10])[0]):
            aid += 1
            code = "SAV-YTH" if seg == "student" and k == 0 else rnd.choice(
                ["CHK-PRM", "SAV-STD"] if seg == "premier" else deposit_codes[:3])
            opened = kyc_done[cid] + timedelta(hours=rnd.uniform(1, 48) + 24 * 30 * k)
            dep = opened + timedelta(hours=rnd.uniform(2, 240)) if rnd.random() < 0.93 else None
            closed = None
            status = "active" if dep else "dormant"
            if dep and rnd.random() < 0.07:
                closed = dep + timedelta(days=rnd.uniform(60, 400))
                status = "closed"
            accounts.append((aid, cid, code, opened))
            q("INSERT INTO accounts VALUES (?,?,?,?,?,?,?,?)",
              (aid, cid, code, ts(opened), ts(dep) if dep else None, ts(closed) if closed else None, status,
               round(rnd.uniform(0, 5000), 2)))
            if code.startswith("CHK") or (code == "SAV-STD" and rnd.random() < 0.3):
                cardid += 1
                ctype = rnd.choice(["Credit Silver", "Credit Gold"] if code == "CHK-PRM"
                                   else ["Debit Classic", "Debit Plus"])
                issued = opened + timedelta(days=rnd.uniform(1, 6))
                act = issued + timedelta(days=rnd.uniform(2, 15)) if rnd.random() < 0.9 else None
                blocked = act + timedelta(days=rnd.uniform(20, 300)) if act and rnd.random() < 0.06 else None
                q("INSERT INTO cards VALUES (?,?,?,?,?,?,?,?)",
                  (cardid, aid, ctype, CARD_FEES[ctype], ts(issued), ts(act) if act else None,
                   ts(blocked) if blocked else None,
                   "blocked" if blocked else "active" if act else "issued")
                  )

    # loan applications and their step-by-step events
    app_id = ev = loan_id = rep = 0
    purposes = {
        "LN-PER": ["consolidate two credit card balances", "pay for a family wedding", "cover medical bills"],
        "LN-AUTO": ["buy a used hybrid car from {m}", "replace a ten-year-old van", "buy a first car"],
        "LN-HOME": ["replace the roof before winter", "fit solar panels", "convert the loft into a bedroom"],
        "LN-SME": ["buy stock for a second shop", "purchase a delivery van", "fit out a cafe kitchen"],
    }
    for cid, name, branch, joined, seg in rnd.sample(customers, round(len(customers) * 0.63)):
        app_id += 1
        code = "LN-SME" if seg == "small business" else rnd.choice(loan_codes[:3])
        grade = rnd.choices("ABCD", [35, 35, 20, 10])[0]
        amount = round(rnd.uniform(3000, 60000 if code != "LN-HOME" else 90000), -2)
        term = rnd.choice([12, 24, 36, 48, 60])
        submitted = kyc_done[cid] + timedelta(days=rnd.uniform(5, 300), hours=rnd.uniform(0, 8))
        purpose = rnd.choice(purposes[code]).format(m=rnd.choice(MERCHANTS))
        officer, uw = person("Loan Officer", branch), person("Underwriter", branch)
        events = []
        t = submitted

        def add(kind, gap_h, who=None, note=None):
            nonlocal t
            t = t + timedelta(hours=gap_h)
            events.append((kind, t, (who or officer)[0], note))

        add("application submitted", 0, note=f"{name} applied at {city_of[branch]} for {amount:,.0f} to {purpose}.")
        add("documents requested", rnd.uniform(1, 30))
        rounds = 1 + (rnd.random() < 0.28) + (rnd.random() < 0.08)
        for r in range(rounds):
            add("documents received", rnd.uniform(10, 120 if r else 70),
                note=(f"Received payslips from {rnd.choice(EMPLOYERS)} and three months of bank statements."
                      if r == 0 else "Customer sent the missing proof of address."))
            if r < rounds - 1:
                add("documents requested", rnd.uniform(2, 24), note="Proof of address was missing or out of date.")
        add("credit check completed", rnd.uniform(0.5, 6))
        slow_branch = city_of[branch] in ("Velden", "Hallow")
        add("underwriting review", rnd.uniform(24, 90) * (2.2 if slow_branch else 1) * (1.6 if grade == "D" else 1),
            who=uw, note=(f"{uw[1]} reviewed affordability: debt-to-income looks "
                          f"{'healthy' if grade in 'AB' else 'stretched'} for a grade {grade} applicant."))
        if amount > 50000 or grade == "D":
            add("senior credit approval", rnd.uniform(20, 96), who=person("Branch Manager", branch),
                note=f"Amount above the {city_of[branch]} branch limit; referred to the regional credit committee.")
        declined = rnd.random() < {"A": 0.04, "B": 0.1, "C": 0.22, "D": 0.45}[grade]
        if declined:
            add("application declined", rnd.uniform(1, 12), who=uw,
                note=f"Declined: {rnd.choice(['income could not be verified', 'existing arrears with another lender', 'debt-to-income above policy'])}.")
            status = "declined"
        else:
            add("application approved", rnd.uniform(1, 12), who=uw)
            add("offer sent", rnd.uniform(0.5, 8))
            if rnd.random() < 0.12:
                add("offer expired", 24 * 14, note=f"{name} did not sign the offer within 14 days.")
                status = "withdrawn"
            else:
                add("offer accepted", rnd.uniform(4, 120))
                add("funds disbursed", rnd.uniform(4, 48),
                    note=f"Funds paid to the account at {city_of[branch]}; first installment due in 30 days.")
                status = "disbursed"
        q("INSERT INTO loan_applications VALUES (?,?,?,?,?,?,?,?,?,?)",
          (app_id, cid, code, branch, amount, term, grade, ts(submitted), status,
           f"I would like to {purpose}. I work with {rnd.choice(EMPLOYERS)} and bank with you in {city_of[branch]}."))
        for kind, at, who, note in events:
            ev += 1
            q("INSERT INTO application_events VALUES (?,?,?,?,?,?)", (ev, app_id, kind, ts(at), who, note))

        if status == "disbursed":
            loan_id += 1
            rate = round(prod[code][3] + GRADE_ADD[grade], 2)
            principal = amount if rnd.random() < 0.8 else round(amount * rnd.uniform(0.6, 0.95), -2)
            mr = rate / 1200
            inst = round(principal * mr / (1 - (1 + mr) ** -term), 2)
            disb = events[-1][1]
            paid_n = min(term, rnd.randint(3, 22))
            loan_state = "repaid early" if rnd.random() < 0.08 else "in arrears" if grade in "CD" and rnd.random() < 0.3 else "current"
            closed = disb + timedelta(days=30 * paid_n + 5) if loan_state == "repaid early" else None
            q("INSERT INTO loans VALUES (?,?,?,?,?,?,?,?,?)",
              (loan_id, app_id, principal, rate, term, inst, ts(disb), ts(closed) if closed else None, loan_state))
            for n in range(1, paid_n + 1):
                rep += 1
                due = (disb + timedelta(days=30 * n)).date()
                late = 0 if rnd.random() < (0.93 if grade in "AB" else 0.75) else rnd.randint(1, 45)
                missed = loan_state == "in arrears" and n == paid_n
                paid = None if missed else datetime.combine(due, datetime.min.time()) + timedelta(days=late, hours=10)
                q("INSERT INTO repayments VALUES (?,?,?,?,?,?,?,?)",
                  (rep, loan_id, n, due.isoformat(), ts(paid) if paid else None, inst, 0.0 if missed else inst,
                   late if not missed else 30))

    # complaints, with a story in each description
    cmp_id = 0
    acc_by_c = {}
    for a in accounts:
        acc_by_c.setdefault(a[1], []).append(a)
    stories = {
        "card fraud": "{n} reported a card payment of {amt} to {m} that they did not make. The card was blocked the same day and a replacement was sent to {city}.",
        "fees and charges": "{n} was charged a {amt} overdraft fee after a salary payment from {e} arrived a day late. They asked for the fee to be refunded.",
        "loan servicing": "{n} says the {city} branch told them the loan installment would move to the 15th, but the direct debit still left on the 1st.",
        "mobile app": "{n} could not log in to the mobile app after the update and missed a transfer to {m}. The app showed an error for three days.",
        "branch service": "{n} waited over an hour at the {city} branch to deposit a cheque from {e} and left without being served.",
        "payment delay": "A transfer of {amt} from {n} to {m} took four working days to arrive, and {m} added a late payment charge.",
    }
    for cid, name, branch, joined, seg in rnd.sample(customers, round(len(customers) * 0.37)):
        cmp_id += 1
        cat = rnd.choice(list(COMPLAINT_TEAMS))
        acc = rnd.choice(acc_by_c[cid])
        opened = acc[3] + timedelta(days=rnd.uniform(10, 400))
        ch = rnd.choice(["phone", "branch", "mobile app", "email", "web chat"])
        ack = opened + timedelta(hours=rnd.uniform(0.5, 30))
        esc = ack + timedelta(hours=rnd.uniform(24, 120)) if rnd.random() < 0.25 else None
        res_from = esc or ack
        resolved = res_from + timedelta(hours=rnd.uniform(4, 200) * (2.5 if cat == "loan servicing" else 1)) \
            if rnd.random() < 0.92 else None
        outcome = rnd.choice(["upheld", "partially upheld", "not upheld"]) if resolved else None
        desc = stories[cat].format(n=name, amt=f"{rnd.uniform(15, 900):,.2f}", m=rnd.choice(MERCHANTS),
                                   city=city_of[branch], e=rnd.choice(EMPLOYERS))
        if resolved:
            desc += f" Resolved on {resolved:%d %B %Y}: {outcome}."
        q("INSERT INTO complaints VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
          (cmp_id, cid, acc[0], ch, cat, COMPLAINT_TEAMS[cat], ts(opened), ts(ack), ts(esc) if esc else None,
           ts(resolved) if resolved else None, outcome, desc))
    con.commit()
    counts = {t: con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
              for (t,) in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")}
    con.close()
    return counts


if __name__ == "__main__":
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    for t, n in build(out).items():
        print(f"{t:20s} {n:>8,}")
    print(f"wrote {out}")
