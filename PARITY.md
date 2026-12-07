# OpenMAIC parity

Reference: OpenMAIC v1.6.1 (MIT), its README and docs, the MAIC paper ("From MOOC to MAIC"), and its GitHub issues. "OpenMAIC" columns cite files in that repo; "Check" says how the Lectern side was verified on 2026-12-06.

Legend: **Same** matches OpenMAIC, **Changed** deliberate difference (reason given), **Dropped** out of scope.

## Generation

| Feature | OpenMAIC | Lectern | Status | Check |
|---|---|---|---|---|
| Topic or PDF to course | `app/api/generate/*`, unpdf | `app/api/generate`, `app/api/upload` (unpdf, 5 files, 50k chars) | Same | Two full courses generated (10 and 6 scenes) |
| Outline prompt, interactive-first outline prompt | `requirements-to-outlines`, `interactive-outlines` | same templates, verbatim | Same | Interactive run produced 4 widget scenes of 6 |
| Language inference | in outline prompt | same | Same | English directive on both courses |
| Generated roster (at least 2, exactly 1 teacher), preset fallback | `agent-profile-generation` | `generateAgentProfiles`, `presetAgents` | Same | 5 and 4 generated agents |
| Built-in roles: Teacher, Assistant, Class Clown, Curious Mind, Note Taker, Deep Thinker | `registry/built-in.ts` | `lib/agents.ts`, verbatim personas and avatars | Same | Home roster picker |
| Slide content (1000 x 562.5 canvas, text, shape, line, chart, latex, table, code) | `slide-content`, renderer package | `generateSlideContent`, `components/slide` | Same | All element types render in browser |
| Slide images and generated media | image/video generation providers | not generated; image elements dropped | Dropped | Needs extra paid providers |
| Quiz content with letter-only option values | `quiz-content`, options contract | `findQuizOptionsContractFailure` retries bad output | Same | `tests/generation.test.ts` |
| Interactive widgets: simulation, diagram, code, game, 3D | five `*-content` templates | same templates, script compile check, KaTeX injection | Same | Simulation, diagram and game scenes played in browser |
| Widget UI language | Chinese UI examples in templates leak into English widgets | examples translated, explicit UI-language rule | Changed | A widget button came out as "启动" before the fix |
| Lecture scripts with page continuity | `slide-actions`, `quiz-actions`, `interactive-actions` | same templates, previous speeches carried forward | Same | Each scene opens with "Building on..." |
| Action rules: discussion last, no pointers off slides | `processActions` | `parseActions`, `processActions` | Same | `tests/generation.test.ts` |
| Student discussions | optional, "at most 1-2", often none | 1-2 planned per course on slide pages | Changed | First course had 0; second got one strong student question |
| JSON repair cascade | `parseJsonResponse` | `lib/server/json-repair.ts`, verbatim | Same | `tests/json-repair.test.ts` |
| Retries: 2 first scene, 5 later, 1-16 s backoff | generation runner | `withRetry` in `run.ts` | Same | Code review |
| Scene concurrency | `PARALLEL_SCENE_CONCURRENCY`, default 1 | same variable, default 3; scripts stay ordered | Changed | 10-scene course in 152 s, first scene at 52 s |
| Classroom opens after first scene | generation preview redirect | `course_created` redirect, sidebar fills in | Same | Redirected at scene 1 of 6 |
| Outline review and edit before content | optional editor | not built | Dropped | Small value for finals review |
| Web search grounding | Tavily step | not built | Dropped | Extra provider |
| PBL scenes | `pbl-renderer` v2/v3 | mapped to slides | Dropped | Large, niche (research notes rank it last) |

## Classroom playback

| Feature | OpenMAIC | Lectern | Status | Check |
|---|---|---|---|---|
| Action timeline: speech, spotlight, laser, whiteboard, widget, discussion | `lib/playback/engine.ts` | `lib/client/store.ts` | Same | Played slide, interactive and quiz scenes |
| Speech without audio: 240 ms/word, 150 ms/CJK char, 2 s minimum, divided by speed | `choreography/timing.ts` | `readingMs` | Same | `tests/classroom.test.ts` |
| Voice (TTS) and dictation (ASR) | multiple providers | none; text on screen, typed questions | Changed | User asked for text only |
| Spotlight with animated mask, laser that flies in | `SpotlightOverlay`, `LaserOverlay` | `components/slide/SlideCanvas.tsx` | Same | Screenshot, title spotlight |
| Effects auto-clear after 5 s | timing constant | `T.effectClear` | Same | Code review |
| Whiteboard: open 2 s, draw 0.8 s, code min(800 + 50n, 3000), clear min(380 + 55n, 1400) | `timing.ts`, whiteboard canvas | `applyBoard`, `Whiteboard.tsx` | Same | Board built during Q&A and discussion |
| Pan and zoom, history snapshots on the board | `whiteboard-canvas.tsx` | not built | Dropped | Polish |
| Speeds 1, 1.25, 1.5, 2; auto-play waits 1.5 s, never leaves quiz or interactive pages | settings, playback | `SPEEDS`, `sceneFinished` | Same | 2x run in browser |
| Play hint, click slide to play or pause | canvas area | `StageView.tsx` | Same | Browser |
| Notes tab: transcript per page, click to jump | `chat/notes` | `ChatPanel.tsx` Notes | Same | Jumped to the last line of scene 6 |
| Scene sidebar with live thumbnails and generating placeholders | `scene-sidebar` | `SceneSidebar.tsx` | Same | Browser |
| Fullscreen, keyboard shortcuts (Space, C, T, arrows) | presentation mode | `Classroom.tsx` | Same | Code review |
| Course end overlay with quiz score | `CourseEnd.tsx` | `StageView.tsx` `CourseEnd` | Same | Code review |
| Light and dark theme, purple primary | `globals.css` `#722ed1` | `app/globals.css` | Same | Both themes rendered |
| Exports (PPTX, HTML, video) | export menu | not built | Dropped | Not needed to study |
| Database and accounts | Postgres | JSON files in `data/stages` | Changed | Local single user |

## Live classroom

| Feature | OpenMAIC | Lectern | Status | Check |
|---|---|---|---|---|
| Director with tools `read_scene`, `call_agent`, `cue_user`, `close_session` | `director.md` prompt, legacy runtime | `lib/server/classroom/prompts.ts`, `director.ts` | Same | Smoke runs and browser |
| Guards: no cue before a visible teacher or TA answer, no close before any agent spoke, 3 refusals end the loop | runtime | `runClassroomTurn` | Same | Code review |
| Closing Q&A right after a question | prompt rule only | `close_session` with `user_done` is refused when the student's last message is a question | Changed | Mistral Small closed 1 of 2 fresh questions before the guard, 0 of 3 after |
| Loop and retry caps | uncapped retries caused a bug (#2122) | 8 Director steps, 120 s per agent turn | Changed | Code review |
| Agent output as a JSON array of text and actions, parsed while streaming | child prompt | `runAgent` with `partial-json`; one object per line (Mistral) is also accepted | Same | Speech and board actions arrived interleaved in 6 s |
| Board actions applied server-side, ids pinned so client and server match | runtime board state | `applyWhiteboardAction` shared by both | Same | `tests/whiteboard.test.ts` |
| Board summary and overlap warnings given to later agents | child prompt state block | `summarizeBoard`, `boardConflicts` | Same | `tests/whiteboard.test.ts` |
| Quiz guard before submission, results-aware review after | child prompt | `quizContext` | Same | "Go over my mistakes" reviewed all 3 misses |
| Interrupt saves the sentence; `user_done` or `back_to_lesson` resumes the lecture | `auto-resume.ts` | `enterLive`, `endSession` | Same | "got it, thanks" closed Q&A and resumed mid-sentence |
| Quick replies (2-4, 60 chars) | `cue_user` options | AskBox chips | Same | Browser |
| Proactive discussion card: 3 s delay, 5 s countdown, Join, pause, Skip | `proactive-card.tsx` | `Dock.tsx` | Same | Card appeared and auto-skipped; Join opened the discussion |
| Discussion opens with the student's question | prompt rule 1, not enforced | the initiator speaks first, enforced in code | Changed | Before the fix the teacher answered first |
| Answer length | teacher 1-2 sentences, hard cap | Thorough (default): bottom-up, 3-6 steps with board, under 120 words. Concise: OpenMAIC caps | Changed | Thorough answers built a table and formula; concise prompt unit-tested |
| Classmates hijacking Q&A (#152, top issue) | students may react after the teacher | same rules; students speak only in planned discussions or when the Director adds a distinct angle | Same | Q&A turns used the teacher only |
| Native tool-calling child runtime | `child-native.md` | legacy JSON runtime only | Dropped | Legacy mode covers the behavior |

## Reception items addressed

| Complaint | Source | Lectern |
|---|---|---|
| Classmates take over the conversation | issue #152 | Teacher answers first; students open only planned discussions |
| Two concepts then exercises, no worked examples | issue #152 | Thorough mode works one example on the board for every answer |
| Text too fast to read, no pause | issue #73 | Word reveal, pause, speed, Notes replay |
| Director retried a failing agent forever | issue #2122 | Hard caps on steps and time |
| Waiting between scenes | issue #152 | Content built 3 scenes ahead |
