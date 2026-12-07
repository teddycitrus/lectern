<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
<div align="center">

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]

</div>

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <h3 align="center">Lectern</h3>
  <p align="center">
    Turn a topic or your course notes into a live classroom with an AI teacher and classmates
    <br />
    <a href="https://github.com/teddycitrus/lectern"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="https://github.com/teddycitrus/lectern/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/teddycitrus/lectern/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li><a href="#architecture">Architecture</a></li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
      </ul>
    </li>
    <li>
      <a href="#usage">Usage</a>
      <ul>
        <li><a href="#in-the-classroom">In the classroom</a></li>
        <li><a href="#keyboard-shortcuts">Keyboard shortcuts</a></li>
        <li><a href="#headless-scripts">Headless scripts</a></li>
      </ul>
    </li>
    <li><a href="#openmaic-parity">OpenMAIC parity</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

<img width="800" alt="Lectern demo: picking a topic, a narrated slide, a live question, a classmate discussion, a quiz and an interactive lab" src="docs/demo.gif" />

Lectern is a local rebuild of [OpenMAIC](https://github.com/THU-MAIC/OpenMAIC), the multi-agent interactive classroom from Tsinghua. You type a topic or attach PDFs, and it generates a full lesson: slides, quizzes and interactive simulations, each with a lecture script. Then it teaches it. A teacher agent talks through the slides with a spotlight and laser pointer, AI classmates raise their hands with questions, and you can interrupt at any point to ask your own. Answers are built up on a whiteboard step by step.

Key capabilities:
* **One prompt to a full class**: outline, classroom roster, slides, quizzes and HTML widgets are generated in order, and the classroom opens as soon as the first scene exists
* **A lecture that plays itself**: speech, spotlight, laser, whiteboard and widget actions run on a timeline with pause, speed, auto-play and resume
* **Live Q&A**: a Director model routes each turn to the teacher, an assistant or a classmate, and their answers stream in with board drawings
* **Classmates who ask**: students open planned discussions with the question a real student would ask, and the teacher answers it from first principles
* **Runs on your keys**: GLM 5.3, Mistral, OpenAI or any OpenAI-compatible server (Ollama, vLLM). Courses are JSON files on disk; there is no database

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![Next.js][Next.js-badge]][Next-url]
* [![React][React-badge]][React-url]
* [![TypeScript][TypeScript-badge]][TypeScript-url]
* [![Tailwind CSS][Tailwind-badge]][Tailwind-url]
* [![Zustand][Zustand-badge]][Zustand-url]
* [![KaTeX][KaTeX-badge]][KaTeX-url]
* [![Vitest][Vitest-badge]][Vitest-url]

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ARCHITECTURE -->
## Architecture

Lectern is one Next.js app. Generation runs as a background job inside the server process and reports progress over server-sent events. The classroom is a client-side playback engine; live questions go to one streaming route per turn.

```mermaid
flowchart LR
  User([Learner])
  subgraph Browser
    Home["Home<br/><sub>topic, materials, roster</sub>"]
    Gen["Generating page<br/><sub>progress bar and ETA</sub>"]
    Room["Classroom<br/><sub>playback engine, board, chat</sub>"]
  end
  subgraph Server["Next.js server"]
    Upload["/api/upload<br/><sub>PDF and text to sources</sub>"]
    Start["/api/generate<br/><sub>starts a run</sub>"]
    Extend["/api/stages/:id/extend<br/><sub>adds scenes to a room</sub>"]
    Run["Generation run<br/><sub>outline, roster, scenes</sub>"]
    Events["/api/generate/:runId<br/><sub>SSE progress</sub>"]
    Chat["/api/chat<br/><sub>Director loop, SSE</sub>"]
    Grade["/api/quiz-grade<br/><sub>short answers</sub>"]
  end
  Store[("data/stages/*.json")]
  LLM(["GLM, Mistral, OpenAI<br/>or compatible endpoint"])

  User --> Home
  Home -- "files" --> Upload
  Home -- "requirement, source text" --> Start
  Start --> Run
  Room -. "new files" .-> Extend
  Extend --> Run
  Run -- "events" --> Events
  Events -- "course_created" --> Gen
  Gen --> Room
  Run -- "scene by scene" --> Store
  Room -- "poll while generating" --> Store
  Room -- "question, board, quiz results" --> Chat
  Chat -- "speech, actions, cue" --> Room
  Room -. "short answers" .-> Grade
  Run --> LLM
  Chat --> LLM
  Grade --> LLM
```

```mermaid
sequenceDiagram
  participant U as Learner
  participant C as Classroom
  participant R as /api/chat
  participant D as Director
  participant T as Teacher agent
  participant L as LLM

  C->>C: lecture playing on slide 3
  U->>C: types "why do we drop the constants?"
  C->>C: pause, save the sentence index
  C->>R: history, scene, board, depth
  R->>D: route the turn (tools)
  D->>L: read_scene, then call_agent teacher
  R->>T: instruction plus scene evidence
  T->>L: stream a JSON array of text and actions
  T-->>C: text_delta, wb_draw_table, wb_draw_latex
  D->>L: cue_user with two quick replies
  R-->>C: cue_user, done
  U->>C: "got it, thanks"
  C->>R: next turn
  D->>L: call_agent teacher (closing line), close_session user_done
  R-->>C: done, closed
  Note over C: Q&A ends and the lecture resumes at the interrupted sentence
```

Generation always runs in this order:

1. The outline is generated first (interactive-first outline prompt when Interactive is on), then the roster: generated for the topic, or the preset you picked, falling back to the built-in teacher, assistant and Class Clown.
2. Slide, quiz and widget content is built ahead up to `PARALLEL_SCENE_CONCURRENCY` scenes at a time (default 3).
3. Lecture scripts are written strictly in order, each continuing from the previous scene's last lines. One or two slide pages are marked as planned student questions.
4. Each finished scene is appended to the course file, and the first one redirects the browser into the classroom.
5. An extend run (Add materials) reuses the room's roster, plans 3 to 8 new scenes that do not repeat the existing outline, and builds them after the last scene, continuing from its final lines. Only one run per room at a time; a second request gets a 409.

Progress is weighted by measured step cost (outline 3, roster 0.5, scene content 4, lecture script 2 per scene). Time left is the elapsed time extrapolated from the completed fraction, shown once at least 6% is done.

A live turn always follows these rules:

1. The Director must call an agent before it can end the turn, and the teacher gives the first substantive answer.
2. `cue_user` is refused until a teacher or assistant has said something visible; `close_session` is refused until any agent has. Three refused calls end the loop.
3. Agent output is parsed while it streams, so speech and board actions appear as they are written. Board actions are applied on the server first and their ids are pinned, so the client board matches what later agents are told.
4. A student-opened discussion always starts with that student asking the question.
5. A Q&A is never closed as "done" right after the student asks a question; the Director has to hand the turn back instead.

Limits that matter:

- Up to 5 uploaded files, merged into at most 50,000 characters of source text.
- Retries: the first scene 2, later scenes 5, with backoff from 1 s up to 16 s; LLM calls retry 3 times on 429 and 5xx.
- A Director loop runs at most 8 steps; one agent turn times out after 120 s; scene evidence is capped at 24,000 characters.
- Generation runs live in server memory. Restarting the server mid-run stops it, but the scenes already written stay usable.
- Interactive scenes run in an iframe sandbox without same-origin access.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* Node.js 20.9 or newer
* An API key for GLM (z.ai or open.bigmodel.cn), Mistral (console.mistral.ai) or OpenAI, or a local OpenAI-compatible server

### Installation

1. Clone the repo
   ```sh
   git clone https://github.com/teddycitrus/lectern.git
   cd lectern
   ```

2. Install dependencies
   ```sh
   npm install
   ```

3. Copy the example environment file and set one provider
   ```sh
   cp .env.example .env.local
   ```

   ```env
   MISTRAL_API_KEY="your-mistral-key"
   ```

   Mistral uses `mistral-large-latest` to build courses and give thorough answers, and `mistral-small-latest` with reasoning off for routing and quick turns. For GLM set `GLM_API_KEY`; for OpenAI set `OPENAI_API_KEY`; for Ollama set `LLM_BASE_URL=http://localhost:11434/v1` and `LLM_MODEL`.

4. Start the app
   ```sh
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE -->
## Usage

Type what you want to learn on the home page, attach slides or notes if you have them, and press **Build room**. Your rooms are listed below the prompt; rooms still building show a live progress bar with time left. Turn on **Interactive** for a lesson built mostly from simulations, diagrams and code playgrounds. The **Class** button picks the roster: generated for the topic, or chosen from the six built-in roles.

### In the classroom

| Control | What it does |
|---|---|
| Click the slide or Play | Starts or pauses the lecture |
| Ask a question | Pauses the lecture; the class answers, then hands the turn back |
| Quick replies | Suggested answers to the teacher's follow-up |
| Back to the lesson | Ends the Q&A and resumes at the interrupted sentence |
| Hand-raised card | A classmate wants to ask something: Join, or let it pass in 5 s |
| Thorough / Concise | Step-by-step answers built up from basics, or OpenMAIC's one-to-two sentence answers |
| Notes | The lecture transcript; click a line to replay from there |
| Go over my mistakes | After a quiz, the teacher walks through what you missed |
| Add materials | Upload more files to this room; new scenes are planned around them and appended while you keep watching |
| Hover a teacher or classmate | Shows their name, role and a one-line profile |

### Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Play or pause |
| T | Focus the question box |
| C | Show or hide notes and chat |
| Left / Right | Previous or next scene in fullscreen |

### Headless scripts

```sh
npm run smoke:generate -- "Big-O for my CSC110 final" --interactive
npm run smoke:chat -- <courseId> "Why is a triangular loop n squared?" 2
```

The first generates a course without the browser and prints timing per step. The second runs one classroom turn against a saved course and prints each event; add a student id as a fourth argument to open a student discussion instead.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- PARITY -->
## OpenMAIC parity

[`PARITY.md`](PARITY.md) lists every OpenMAIC feature with where it lives here, how it was checked, and each deliberate difference (no voice, no PBL scenes, no database, no exports).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

Contributions are welcome. If you have a suggestion, please fork the repo and open a pull request, or file an issue with the `enhancement` label.

1. Fork the project
2. Create your feature branch (`git checkout -b feature/my-feature`)
3. Run `npm test`, `npm run lint` and `npm run build`
4. Commit your changes (`git commit -m 'Add my feature'`)
5. Push to the branch and open a pull request

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the MIT License. See `LICENSE` for more information. Prompts, personas, avatars and parsing code adapted from OpenMAIC keep their MIT notice in `NOTICE`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

Project Link: [https://github.com/teddycitrus/lectern](https://github.com/teddycitrus/lectern)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & BADGES -->
[contributors-shield]: https://img.shields.io/github/contributors/teddycitrus/lectern.svg?style=for-the-badge&cacheSeconds=60
[contributors-url]: https://github.com/teddycitrus/lectern/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/teddycitrus/lectern.svg?style=for-the-badge&cacheSeconds=60
[forks-url]: https://github.com/teddycitrus/lectern/network/members
[stars-shield]: https://img.shields.io/github/stars/teddycitrus/lectern.svg?style=for-the-badge&cacheSeconds=60
[stars-url]: https://github.com/teddycitrus/lectern/stargazers
[issues-shield]: https://img.shields.io/github/issues/teddycitrus/lectern.svg?style=for-the-badge&cacheSeconds=60
[issues-url]: https://github.com/teddycitrus/lectern/issues
[license-shield]: https://img.shields.io/github/license/teddycitrus/lectern.svg?style=for-the-badge&cacheSeconds=60
[license-url]: https://github.com/teddycitrus/lectern/blob/main/LICENSE

[Next.js-badge]: https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white
[Next-url]: https://nextjs.org/
[React-badge]: https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://react.dev/
[TypeScript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[Tailwind-badge]: https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white
[Tailwind-url]: https://tailwindcss.com/
[Zustand-badge]: https://img.shields.io/badge/Zustand-443E38?style=for-the-badge&logo=react&logoColor=white
[Zustand-url]: https://zustand.docs.pmnd.rs/
[KaTeX-badge]: https://img.shields.io/badge/KaTeX-008080?style=for-the-badge&logo=latex&logoColor=white
[KaTeX-url]: https://katex.org/
[Vitest-badge]: https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[Vitest-url]: https://vitest.dev/
