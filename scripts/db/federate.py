"""Query several daily partitions as one database.
usage: federate.py 'parts/*.duckdb' "SELECT count(*) FROM v_ld_position"
   or: from federate import attach; con = attach(duckdb.connect(), glob.glob("parts/*.duckdb"))
Every partition is attached as p_YYYY_MM_DD (read-only by default). The v_* views are unioned by column name across
partitions in the in-memory catalog (NULL where an older partition lacks the column), the dimension and catalog tables
come from the last partition, and `partition` lists every partition with its checksums."""
import glob, os, re, sys, time
import duckdb

def attach(con, files, read_only=True):
    names = []
    for f in sorted(files):
        n = "p_" + re.sub(r"\W", "_", os.path.basename(f).removesuffix(".duckdb"))
        con.execute(f"ATTACH '{f}' AS {n}" + (" (READ_ONLY)" if read_only else "")); names.append(n)
    views = {}
    for n in names:
        for (v,) in con.execute("SELECT view_name FROM duckdb_views() WHERE database_name = ? AND NOT internal", [n]).fetchall(): views.setdefault(v, []).append(n)
    print(f"{time.strftime('%H:%M:%S')} [devlog] federate.attach.views n={len(views)} partitions={len(names)}", file=sys.stderr)
    for v, having in views.items():
        con.execute(f"CREATE OR REPLACE VIEW memory.main.{v} AS " + " UNION ALL BY NAME ".join(f"SELECT * FROM {n}.{v}" for n in having))
    for t in ("station", "meta_table", "meta_column"):
        con.execute(f"CREATE OR REPLACE VIEW memory.main.{t} AS SELECT * FROM {names[-1]}.{t}")
    con.execute("CREATE OR REPLACE VIEW memory.main.partition AS " + " UNION ALL ".join(f"SELECT '{n}' AS partition, * FROM {n}.checksum" for n in names))
    return con

if __name__ == "__main__":
    con = attach(duckdb.connect(), glob.glob(sys.argv[1]))
    rows = con.execute(sys.argv[2]).fetchall()
    print(*(d[0] for d in con.description), sep="\t")
    for r in rows: print(*r, sep="\t")
