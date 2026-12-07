/**
 * Course data model. Field names follow the OpenMAIC DSL (MIT, see NOTICE)
 * so generated content and prompts stay interchangeable.
 */

// ---------- Slides ----------

export const CANVAS_W = 1000;
export const CANVAS_H = 562.5;

export interface ElementBase {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  rotate?: number;
}

export interface TextElement extends ElementBase {
  type: 'text';
  content: string;
  defaultFontName?: string;
  defaultColor?: string;
  lineHeight?: number;
  opacity?: number;
  fill?: string;
}

export interface ShapeElement extends ElementBase {
  type: 'shape';
  path: string;
  viewBox: [number, number];
  fill: string;
  fixedRatio?: boolean;
  opacity?: number;
  outline?: { width?: number; color?: string; style?: string };
  text?: { content: string; defaultColor?: string; align?: 'top' | 'middle' | 'bottom' };
}

export interface LineElement extends Omit<ElementBase, 'height' | 'rotate'> {
  type: 'line';
  height?: number;
  start: [number, number];
  end: [number, number];
  style: 'solid' | 'dashed' | 'dotted';
  color: string;
  points: [LinePoint, LinePoint];
  broken?: [number, number];
  broken2?: [number, number];
  curve?: [number, number];
  cubic?: [[number, number], [number, number]];
}
export type LinePoint = '' | 'arrow' | 'dot';

export type ChartType = 'bar' | 'column' | 'line' | 'pie' | 'ring' | 'area' | 'radar' | 'scatter';
export interface ChartElement extends ElementBase {
  type: 'chart';
  chartType: ChartType;
  data: { labels: string[]; legends: string[]; series: number[][] };
  themeColors: string[];
  options?: { lineSmooth?: boolean; stack?: boolean };
  textColor?: string;
}

export interface LatexElement extends ElementBase {
  type: 'latex';
  latex: string;
  html?: string;
  color?: string;
  align?: 'left' | 'center' | 'right';
}

export interface TableCell {
  id: string;
  colspan: number;
  rowspan: number;
  text: string;
  style?: { bold?: boolean; color?: string; backcolor?: string; fontsize?: string; align?: string };
}
export interface TableElement extends ElementBase {
  type: 'table';
  colWidths: number[];
  data: TableCell[][];
  outline?: { width?: number; style?: string; color?: string };
  theme?: { color?: string; rowHeader?: boolean; colHeader?: boolean };
  cellMinHeight?: number;
}

export interface ImageElement extends ElementBase {
  type: 'image';
  src: string;
  fixedRatio?: boolean;
  radius?: number;
}

export interface CodeElement extends ElementBase {
  type: 'code';
  language: string;
  lines: { id: string; content: string }[];
  fileName?: string;
  fontSize?: number;
}

export type SlideElement =
  | TextElement
  | ShapeElement
  | LineElement
  | ChartElement
  | LatexElement
  | TableElement
  | ImageElement
  | CodeElement;

export interface SlideBackground {
  type: 'solid' | 'gradient' | 'image';
  color?: string;
  gradient?: { type: 'linear' | 'radial'; colors: { pos: number; color: string }[]; rotate?: number };
  image?: { src: string; size?: 'cover' | 'contain' | 'repeat' };
}

export interface SlideTheme {
  backgroundColor: string;
  themeColors: string[];
  fontColor: string;
  fontName: string;
}

export interface Slide {
  id: string;
  viewportSize: number;
  viewportRatio: number;
  theme: SlideTheme;
  elements: SlideElement[];
  background?: SlideBackground;
  remark?: string;
}

// ---------- Quiz ----------

export type QuestionType = 'single' | 'multiple' | 'short_answer';
export interface QuizQuestion {
  id: string;
  type: QuestionType;
  question: string;
  options?: { label: string; value: string }[];
  answer?: string[];
  analysis?: string;
  commentPrompt?: string;
  hasAnswer?: boolean;
  points?: number;
}

// ---------- Actions ----------

interface ActionBase {
  id: string;
}
export interface SpeechAction extends ActionBase {
  type: 'speech';
  text: string;
  /** Agent speaking; omitted means the teacher. */
  agentId?: string;
}
export interface SpotlightAction extends ActionBase {
  type: 'spotlight';
  elementId: string;
  dimOpacity?: number;
}
export interface LaserAction extends ActionBase {
  type: 'laser';
  elementId: string;
  color?: string;
}
export interface DiscussionAction extends ActionBase {
  type: 'discussion';
  topic: string;
  prompt?: string;
  agentId?: string;
}
export interface WidgetAction extends ActionBase {
  type: 'widget_highlight' | 'widget_setState' | 'widget_annotation' | 'widget_reveal';
  target?: string;
  state?: Record<string, unknown>;
  content?: string;
}
export interface WbOpen extends ActionBase {
  type: 'wb_open' | 'wb_close' | 'wb_clear';
}
export interface WbDrawText extends ActionBase {
  type: 'wb_draw_text';
  elementId?: string;
  content: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  fontSize?: number;
  color?: string;
}
export interface WbDrawShape extends ActionBase {
  type: 'wb_draw_shape';
  elementId?: string;
  shape: 'rectangle' | 'circle' | 'triangle';
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor?: string;
}
export interface WbDrawLatex extends ActionBase {
  type: 'wb_draw_latex';
  elementId?: string;
  latex: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  color?: string;
}
export interface WbDrawLine extends ActionBase {
  type: 'wb_draw_line';
  elementId?: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  color?: string;
  width?: number;
  style?: 'solid' | 'dashed';
  points?: [LinePoint, LinePoint];
}
export interface WbDrawChart extends ActionBase {
  type: 'wb_draw_chart';
  elementId?: string;
  chartType: ChartType;
  x: number;
  y: number;
  width: number;
  height: number;
  data: { labels: string[]; legends: string[]; series: number[][] };
  themeColors?: string[];
}
export interface WbDrawTable extends ActionBase {
  type: 'wb_draw_table';
  elementId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  data: string[][];
}
export interface WbDrawCode extends ActionBase {
  type: 'wb_draw_code';
  elementId?: string;
  language: string;
  code: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  fileName?: string;
}
export interface WbDelete extends ActionBase {
  type: 'wb_delete';
  elementId: string;
}

export type WhiteboardAction =
  | WbOpen
  | WbDrawText
  | WbDrawShape
  | WbDrawLatex
  | WbDrawLine
  | WbDrawChart
  | WbDrawTable
  | WbDrawCode
  | WbDelete;

export type Action =
  | SpeechAction
  | SpotlightAction
  | LaserAction
  | DiscussionAction
  | WidgetAction
  | WhiteboardAction;

export const FIRE_AND_FORGET = ['spotlight', 'laser'] as const;

// ---------- Scenes ----------

export type SceneType = 'slide' | 'quiz' | 'interactive';
export type WidgetType = 'simulation' | 'diagram' | 'code' | 'game' | 'visualization3d';

export type SceneContent =
  | { type: 'slide'; canvas: Slide }
  | { type: 'quiz'; questions: QuizQuestion[] }
  | { type: 'interactive'; html: string; widgetType: WidgetType; widgetConfig?: unknown };

export interface Scene {
  id: string;
  outlineId: string;
  type: SceneType;
  title: string;
  order: number;
  content: SceneContent;
  actions: Action[];
}

export interface SceneOutline {
  id: string;
  type: SceneType;
  title: string;
  description: string;
  keyPoints: string[];
  teachingObjective?: string;
  estimatedDuration?: number;
  order: number;
  languageNote?: string;
  quizConfig?: { questionCount: number; difficulty: string; questionTypes: QuestionType[] };
  widgetType?: WidgetType;
  widgetOutline?: Record<string, unknown>;
  interactiveConfig?: { conceptName?: string; conceptOverview?: string; designIdea?: string; subject?: string };
}

// ---------- Agents ----------

export type AgentRole = 'teacher' | 'assistant' | 'student';
export interface Agent {
  id: string;
  name: string;
  role: AgentRole;
  persona: string;
  avatar: string;
  color: string;
  priority: number;
}

// ---------- Stage (course) ----------

export interface Stage {
  id: string;
  name: string;
  requirement: string;
  languageDirective: string;
  createdAt: number;
  updatedAt: number;
  agents: Agent[];
  outlines: SceneOutline[];
  scenes: Scene[];
  status: 'generating' | 'ready' | 'failed';
  error?: string;
  interactiveMode?: boolean;
  /** The generation run currently building scenes, for live progress. */
  buildRunId?: string;
  /** Files added to this room, newest last. */
  materials?: { name: string; pages?: number; addedAt: number }[];
}

export interface StageSummary {
  id: string;
  name: string;
  createdAt: number;
  sceneCount: number;
  outlineCount: number;
  status: Stage['status'];
  buildRunId?: string;
  agents: Pick<Agent, 'id' | 'name' | 'avatar' | 'color' | 'role'>[];
}
