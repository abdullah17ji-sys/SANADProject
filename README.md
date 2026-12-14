<p align="center">
  <img src="public/logo.png" alt="SANAD logo" width="120">
</p>

<h1 align="center">SANAD</h1>

A platform where instructors create their own online academy, and students learn from it. Arabic and English.

- **Instructors** sign up on the main site, create an academy and courses, run quizzes, surveys and live sessions, and build lessons with AI Studio.
- **Students** sign up on an academy's own address (`<academy>.<root domain>`).

## Built with

Next.js 16, React 19, Tailwind CSS 4, Supabase, Mastra with OpenRouter (AI), LiveKit (live sessions), Remotion (lesson videos).

## Run it locally

You need Node.js 20.9 or later and a Supabase project.

```bash
npm install
cp .env.example .env    # then fill in your keys
npm run dev
```

Open <http://localhost:6060>.

For local development set `NEXT_PUBLIC_ROOT_DOMAIN=localhost`. An academy is then at `http://<academy>.localhost:6060`.

`.env.example` explains every setting. The database schema is in `supabase/migrations`.

To render lesson videos, run the worker in a second terminal:

```bash
npm run studio:render-worker
```

## Commands

| Command                    | What it does                                |
| -------------------------- | ------------------------------------------- |
| `npm run dev`              | Start the development server                |
| `npm run build`            | Build for production                        |
| `npm start`                | Run the production build                    |
| `npm test`                 | Unit tests                                  |
| `npm run test:integration` | Database tests (needs `npx supabase start`) |
| `npm run lint`             | Check the code                              |
| `npm run format`           | Format the code                             |

## Project layout

```text
src/
├── app/            pages and API routes
├── components/     UI components
├── services/       business logic
├── repositories/   data access
├── lib/            shared helpers
├── mastra/         AI agents
└── studio-video/   lesson video templates
supabase/           database migrations
tests/              unit and integration tests
```

Colors and button styles are in `src/app/globals.css`. The course search layer is described in [docs/rag.md](docs/rag.md).
