/** أنواع ألعاب الحفل المصغّرة ودوال العرض المساعدة. الخادم (005_mini_games.sql) هو الحكم الوحيد على النتائج. */

export type GameKind = 'ttt' | 'rps';
export type GameStatus = 'pending' | 'active' | 'finished' | 'declined' | 'cancelled' | 'abandoned';
export type Side = 'p1' | 'p2';
export type Mark = 'X' | 'O';
export type Cell = '' | Mark;
export type RpsChoice = 'rock' | 'paper' | 'scissors';

export interface TttState {
  board: Cell[];
  turn: Mark | null;
  starter: Mark;
  winner: Mark | 'draw' | null;
  line: number[] | null;
}

export interface RpsRound {
  round: number;
  p1: RpsChoice;
  p2: RpsChoice;
  result: Side | 'draw';
}

export interface RpsState {
  round: number;
  target: number;
  score: { p1: number; p2: number; draws: number };
  locked: Record<Side, boolean>;
  last: RpsRound | null;
  winner: Side | null;
}

/** صف جدول mini_games كما يصل من Supabase (state عام فقط، ولا يحوي اختيارًا سريًا أبدًا) */
export interface MiniGameRow {
  id: string;
  wedding_id: string;
  kind: GameKind;
  p1: string;
  p2: string;
  status: GameStatus;
  state: unknown;
  p1_rematch: boolean;
  p2_rematch: boolean;
  ended_by: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export const GAME_COLS = 'id,wedding_id,kind,p1,p2,status,state,p1_rematch,p2_rematch,ended_by,version,created_at,updated_at';

/** مهلة التحدّي المعلّق: نفس القيمة في الخادم (دقيقتان) */
export const INVITE_TTL_MS = 120_000;

export const GAME_LABEL: Record<GameKind, string> = { ttt: 'إكس أو', rps: 'حجر ورقة مقص' };
export const CHOICE_LABEL: Record<RpsChoice, string> = { rock: 'حجر', paper: 'ورقة', scissors: 'مقص' };

export const isOpenStatus = (s: GameStatus) => s === 'pending' || s === 'active';

export function sideOf(g: Pick<MiniGameRow, 'p1' | 'p2'>, pid: string): Side | null {
  return g.p1 === pid ? 'p1' : g.p2 === pid ? 'p2' : null;
}

export const otherSide = (s: Side): Side => (s === 'p1' ? 'p2' : 'p1');

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isChoice = (v: unknown): v is RpsChoice => v === 'rock' || v === 'paper' || v === 'scissors';
const isMark = (v: unknown): v is Mark => v === 'X' || v === 'O';
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** يتحقق من شكل حالة إكس أو القادمة من الشبكة، ويعيد null بدل أن يكسر الواجهة إن كانت غير سليمة */
export function parseTtt(state: unknown): TttState | null {
  if (!isObj(state)) return null;
  const { board, turn, starter, winner, line } = state;
  if (!Array.isArray(board) || board.length !== 9 || !board.every((c) => c === '' || isMark(c))) return null;
  if (!(turn === null || isMark(turn))) return null;
  if (!isMark(starter)) return null;
  if (!(winner === null || winner === 'draw' || isMark(winner))) return null;
  if (!(line === null || (Array.isArray(line) && line.length === 3 && line.every((i) => Number.isInteger(i) && i >= 0 && i <= 8)))) return null;
  return { board: board as Cell[], turn, starter, winner, line };
}

export function parseRps(state: unknown): RpsState | null {
  if (!isObj(state)) return null;
  const { round, target, score, locked, last, winner } = state;
  if (!isCount(round) || !isCount(target) || target < 1) return null;
  if (!isObj(score) || !isCount(score.p1) || !isCount(score.p2) || !isCount(score.draws)) return null;
  if (!isObj(locked) || typeof locked.p1 !== 'boolean' || typeof locked.p2 !== 'boolean') return null;
  if (!(winner === null || winner === 'p1' || winner === 'p2')) return null;
  let parsedLast: RpsRound | null = null;
  if (last !== null) {
    if (!isObj(last) || !isCount(last.round) || !isChoice(last.p1) || !isChoice(last.p2)) return null;
    if (!(last.result === 'p1' || last.result === 'p2' || last.result === 'draw')) return null;
    parsedLast = { round: last.round, p1: last.p1, p2: last.p2, result: last.result };
  }
  return {
    round,
    target,
    score: { p1: score.p1, p2: score.p2, draws: score.draws },
    locked: { p1: locked.p1, p2: locked.p2 },
    last: parsedLast,
    winner,
  };
}

/** هل ينتظر مني اللاعب إجراءً الآن؟ (لشارة الانتباه على زر الألعاب) */
export function awaitingMe(g: MiniGameRow, myPid: string): boolean {
  if (g.status !== 'active') return false;
  const side = sideOf(g, myPid);
  if (!side) return false;
  if (g.kind === 'ttt') {
    const s = parseTtt(g.state);
    return !!s && s.turn === (side === 'p1' ? 'X' : 'O');
  }
  const s = parseRps(g.state);
  return !!s && !s.locked[side];
}
