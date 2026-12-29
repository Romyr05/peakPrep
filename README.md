# PeakPrep

Unofficial, game-style practice for the P&G online assessments.

**Live site:** https://romyr05.github.io/peakPrep/

- **Digit, Switch and Grid**: built from P&G's published rules and example screens, timed or untimed
- **Mock test**: all three back to back (24 minutes), or a 6-minute sprint
- **PEAK**: a four-section rehearsal, 20 scenarios and the five factors
- **Reasoning**: numerical, logical, verbal and figural questions, with a rematch list for the ones you miss
- **Interview**: speaking drill, story bank and question list
- **The climb**: eight camps you reach by showing a skill, three daily quests, levels, streaks and badges
- **Guide**: every claim about the real tests, tagged Official, Confirmed, Reported or Doubtful, with sources

## Run it

No build step and nothing to install. JavaScript modules need a web server, so opening `index.html` by double-click won't work:

    python3 -m http.server 8000     # then open http://localhost:8000
    node --test                     # checks the puzzle, quest and backup logic

## Where things are

| File | Job |
|---|---|
| `js/engine.js` | Makes and checks puzzles |
| `js/questions.js` | Reasoning question generators |
| `js/content.js` | All the wording: scenarios, interview questions, research |
| `js/progress.js` | EXP, streaks, quests, camps, badges, backups, sync merge |
| `js/db.js` | The local database (IndexedDB) |
| `js/sync.js` | Optional Supabase cloud sync (Auth + Postgres RLS) |
| `js/supabase-config.js` | Public Supabase Project URL and publishable key |
| `supabase/schema.sql` | Postgres table and Row-Level Security policies |
| `js/draw.js` | SVG pictures |
| `js/games.js` | Game screens |
| `js/app.js` | Pages and navigation |

Progress is stored locally in IndexedDB so the app works offline. Sign in under **Progress > Cloud sync** with the same email on your phone and PC to sync automatically through Supabase (free Postgres tier), or use **Progress > Download backup** to move saves manually. Progress from the old version is copied over on the first visit.

Not affiliated with or endorsed by Procter & Gamble. All questions are original.
