import { ROOMS, DIFFICULTY_ORDER, isRoomOpen, type Difficulty, type RoomId } from '../data/rooms';
import { Minimap } from './minimap';
import { sfx } from './sfx';

export interface DialogueLine {
  speaker: string;
  role: string;
  portrait: string;
  text: string;
  phone?: boolean;
}

export interface CaseOutcome {
  title: string;
  patientName: string;
  answer: RoomId;
  why: string;
  correct: boolean;
  timedOut: boolean;
  points: number;
  cluesUsed: number;
  wrongRooms: number;
}

export interface RunSummary {
  difficulty: Difficulty | 'practice';
  outcomes: CaseOutcome[];
  total: number;
  max: number;
  strikes: number;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) {
    el.className = cls;
  }
  if (text) {
    el.textContent = text;
  }
  return el;
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', `btn ${cls}`, label);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    sfx.click();
    onClick();
  });
  return b;
}

function roomChip(id: RoomId): HTMLSpanElement {
  const s = h('span', 'room-chip', ROOMS[id].short);
  s.style.background = ROOMS[id].color;
  return s;
}

const DIFF_COPY: Record<Difficulty, { name: string; desc: string }> = {
  easy: { name: 'Easy', desc: 'First week on the job. Four rooms, clear instructions.' },
  medium: { name: 'Medium', desc: 'Six rooms. You will need to think about what the test must show.' },
  hard: { name: 'Hard', desc: 'All seven rooms. Research studies and trickier patients.' },
};

export class Hud {
  readonly minimap: Minimap;
  private hud = h('div', 'hud');
  private caseLabel = h('div', 'label');
  private caseTitle = h('div', 'title');
  private caseTopic = h('div', 'topic');
  private strikesEl = h('div', 'strikes');
  private timerEl = h('div', 'timer');
  private timerSub = h('div', 'timer-sub');
  private scoreBig = h('div', 'big');
  private scoreSmall = h('div', 'small');
  private objectiveEl = h('div', 'objective');
  private actions = h('div', 'actions');
  private clueBox = h('div', 'clue-box');
  private hintBtn: HTMLButtonElement;
  private briefBtn: HTMLButtonElement;
  private scanBtn: HTMLButtonElement;
  private overlay: HTMLElement | null = null;
  private dialogueEl: HTMLElement | null = null;
  private menuEl: HTMLElement | null = null;
  private onHint: () => void = () => {};
  private onBrief: () => void = () => {};
  private onScan: () => void = () => {};
  private lastWhole = -1;

  constructor(private root: HTMLElement, onMinimapPick: (x: number, z: number) => void, onPause: () => void) {
    this.minimap = new Minimap(onMinimapPick);

    const top = h('div', 'hud-top');
    const card = h('div', 'case-card');
    card.append(this.caseLabel, this.caseTitle, this.caseTopic, this.strikesEl);
    const mid = h('div', 'timer-pill passthrough');
    mid.append(this.timerEl, this.timerSub);
    const right = h('div');
    const score = h('div', 'score-card');
    score.append(this.scoreBig, this.scoreSmall);
    const tb = h('div', 'top-buttons');
    const mute = h('button', 'icon-btn', sfx.isMuted() ? 'Unmute' : 'Mute');
    mute.addEventListener('click', (e) => {
      e.stopPropagation();
      sfx.setMuted(!sfx.isMuted());
      mute.textContent = sfx.isMuted() ? 'Unmute' : 'Mute';
    });
    const pause = h('button', 'icon-btn', 'Pause');
    pause.addEventListener('click', (e) => {
      e.stopPropagation();
      sfx.click();
      onPause();
    });
    tb.append(mute, pause);
    right.append(score, tb);
    top.append(card, mid, right);

    const mm = h('div', 'minimap-wrap');
    mm.append(this.minimap.el, h('div', 'minimap-hint', 'Tap the map to walk there'));

    this.hintBtn = button('Hint', 'warn', () => this.onHint());
    this.briefBtn = button('Re-read briefing', 'secondary', () => this.onBrief());
    this.scanBtn = button('Scan in this room', 'scan-here', () => this.onScan());
    this.scanBtn.style.display = 'none';
    this.clueBox.style.display = 'none';
    this.actions.append(this.clueBox, this.scanBtn, this.hintBtn, this.briefBtn);

    this.hud.append(top, this.objectiveEl, mm, this.actions);
    this.hud.style.display = 'none';
    this.root.append(this.hud);
  }

  // ---------- state queries ----------

  isBlocking(): boolean {
    return this.overlay !== null || this.dialogueEl !== null;
  }

  // ---------- HUD widgets ----------

  showHud(v: boolean): void {
    this.hud.style.display = v ? '' : 'none';
  }

  setCase(index: number, total: number, practice: boolean, title: string, topic: string): void {
    this.caseLabel.textContent = practice ? 'PRACTICE' : `CASE ${index + 1} OF ${total}`;
    this.caseTitle.textContent = title;
    this.caseTopic.textContent = topic;
  }

  setStrikes(n: number, show: boolean): void {
    this.strikesEl.innerHTML = '';
    if (!show) {
      return;
    }
    this.strikesEl.append(h('span', '', 'Warnings'));
    for (let k = 0; k < 3; k++) {
      this.strikesEl.append(h('div', k < n ? 'strike on' : 'strike', 'X'));
    }
  }

  setTimer(seconds: number | null, paused: boolean): void {
    if (seconds === null) {
      this.timerEl.textContent = '--';
      this.timerEl.className = 'timer';
      this.timerSub.textContent = 'no timer in practice';
      return;
    }
    const whole = Math.ceil(seconds);
    this.timerEl.textContent = String(whole);
    this.timerEl.className = `timer${whole <= 15 ? ' low' : ''}${paused ? ' paused' : ''}`;
    this.timerSub.textContent = paused ? 'timer paused' : 'seconds left';
    if (!paused && whole <= 10 && whole !== this.lastWhole) {
      sfx.tick();
    }
    this.lastWhole = whole;
  }

  setScore(total: number, caseWorth: number): void {
    this.scoreBig.textContent = String(total);
    this.scoreSmall.textContent = `case worth ${caseWorth}`;
  }

  setObjective(text: string): void {
    this.objectiveEl.textContent = text;
  }

  setHint(nextCost: number | null, onHint: () => void): void {
    this.onHint = onHint;
    if (nextCost === null) {
      this.hintBtn.textContent = 'No hints left';
      this.hintBtn.disabled = true;
    } else {
      this.hintBtn.textContent = `Hint (-${nextCost} points)`;
      this.hintBtn.disabled = false;
    }
  }

  setBriefing(onBrief: () => void): void {
    this.onBrief = onBrief;
  }

  setClues(clues: string[]): void {
    if (clues.length === 0) {
      this.clueBox.style.display = 'none';
      return;
    }
    this.clueBox.style.display = '';
    this.clueBox.innerHTML = '';
    this.clueBox.append(h('div', 'clue-title', 'HINTS'));
    clues.forEach((c, i) => this.clueBox.append(h('p', '', `${i + 1}. ${c}`)));
  }

  setScanHere(roomId: RoomId | null, onScan: () => void): void {
    this.onScan = onScan;
    if (!roomId) {
      this.scanBtn.style.display = 'none';
      return;
    }
    this.scanBtn.style.display = '';
    this.scanBtn.textContent = `Scan here: ${ROOMS[roomId].short}`;
    this.scanBtn.style.background = ROOMS[roomId].color;
  }

  toast(text: string, kind: 'good' | 'bad' | '' = ''): void {
    const t = h('div', `toast ${kind}`, text);
    this.root.append(t);
    setTimeout(() => t.remove(), 2700);
  }

  // A phone notification from someone, sliding in from the right.
  text(from: string, body: string): void {
    const t = h('div', 'text-msg');
    t.append(h('div', 'from', from), h('div', 'body', body));
    this.root.append(t);
    sfx.phone();
    setTimeout(() => t.remove(), 4300);
  }

  popup(text: string, color: string, x: number, y: number): void {
    const p = h('div', 'popup', text);
    p.style.color = color;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    this.root.append(p);
    setTimeout(() => p.remove(), 1500);
  }

  // ---------- dialogue ----------

  dialogue(lines: DialogueLine[], onDone: () => void): void {
    this.closeDialogue();
    let i = 0;
    const el = h('div', 'dialogue');
    const img = h('img');
    const body = h('div');
    body.style.flex = '1';
    const who = h('div', 'who');
    const text = h('div', 'text');
    const next = h('div', 'next');
    const nextBtn = h('button', 'btn', 'Continue');
    next.append(nextBtn);
    body.append(who, text, next);
    el.append(img, body);
    this.root.append(el);
    this.dialogueEl = el;

    let typing: number | undefined;
    let full = '';
    const finishTyping = (): boolean => {
      if (typing !== undefined) {
        clearInterval(typing);
        typing = undefined;
        text.textContent = full;
        return true;
      }
      return false;
    };
    const show = (): void => {
      const line = lines[i];
      img.src = line.portrait;
      who.innerHTML = '';
      who.append(document.createTextNode(line.speaker));
      who.append(h('small', '', line.role));
      if (line.phone) {
        who.append(h('span', 'phone-tag', 'ON THE PHONE'));
        if (i === 0) {
          sfx.phone();
        }
      }
      full = line.text;
      text.textContent = '';
      let n = 0;
      typing = window.setInterval(() => {
        n += 2;
        text.textContent = full.slice(0, n);
        if (n >= full.length) {
          finishTyping();
        }
      }, 16);
      nextBtn.textContent = i === lines.length - 1 ? 'Got it' : 'Continue';
    };
    const advance = (e: Event): void => {
      e.stopPropagation();
      if (finishTyping()) {
        return;
      }
      sfx.blip();
      i++;
      if (i >= lines.length) {
        this.closeDialogue();
        onDone();
        return;
      }
      show();
    };
    el.addEventListener('click', advance);
    show();
  }

  closeDialogue(): void {
    this.dialogueEl?.remove();
    this.dialogueEl = null;
  }

  // ---------- modals ----------

  private openOverlay(content: HTMLElement, cls = 'backdrop'): HTMLElement {
    this.closeOverlay();
    const b = h('div', cls);
    b.append(content);
    b.addEventListener('click', (e) => e.stopPropagation());
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(b);
    this.overlay = b;
    return b;
  }

  closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  confirmRoom(roomId: RoomId, patientName: string, onYes: () => void, onNo: () => void): void {
    const r = ROOMS[roomId];
    const m = h('div', 'modal');
    const title = h('h2');
    title.append(document.createTextNode('Scan here? '), roomChip(roomId));
    m.append(title);
    m.append(h('div', 'sub', `${r.full}`));
    const why = h('div', 'why', r.blurb);
    m.append(why);
    m.append(h('div', 'sub', `Is this the right test for ${patientName}? A wrong room costs 4 points.`));
    const row = h('div', 'row');
    row.append(
      button('Not this room', 'secondary', () => {
        this.closeOverlay();
        onNo();
      }),
      button('Yes, scan', '', () => {
        this.closeOverlay();
        onYes();
      }),
    );
    m.append(row);
    this.openOverlay(m);
  }

  caseResult(o: CaseOutcome, isLast: boolean, onNext: () => void): void {
    const m = h('div', 'modal');
    if (o.timedOut) {
      m.append(h('h2', '', 'Out of time'));
      m.append(h('div', 'sub', `Dr. Mehra took ${o.patientName} herself. You got a written warning.`));
    } else {
      m.append(h('h2', '', o.correct ? 'Nailed it' : 'Done'));
      m.append(h('div', 'sub', `${o.patientName} is in the scanner.`));
    }
    const pts = h('div', `points ${o.points > 0 ? 'good' : 'bad'}`, `+${o.points}`);
    pts.style.marginTop = '12px';
    m.append(pts);
    const parts: string[] = [];
    if (o.cluesUsed > 0) {
      parts.push(`${o.cluesUsed} hint${o.cluesUsed > 1 ? 's' : ''} used`);
    }
    if (o.wrongRooms > 0) {
      parts.push(`${o.wrongRooms} wrong room${o.wrongRooms > 1 ? 's' : ''}`);
    }
    if (parts.length > 0) {
      m.append(h('div', 'breakdown', parts.join(' · ')));
    }
    const why = h('div', 'why');
    const lead = h('b', '', 'Right answer: ');
    why.append(lead, roomChip(o.answer), h('br'), document.createTextNode(o.why));
    m.append(why);
    const row = h('div', 'row');
    row.append(
      button(isLast ? 'See my review' : 'Next case', '', () => {
        this.closeOverlay();
        onNext();
      }),
    );
    m.append(row);
    this.openOverlay(m);
  }

  runEnd(s: RunSummary, onAgain: () => void, onMenu: () => void): void {
    const m = h('div', 'modal');
    m.append(h('h2', '', s.difficulty === 'practice' ? 'Practice complete' : 'Performance review'));
    const pct = s.max > 0 ? s.total / s.max : 0;
    let rank = 'Unpaid Intern';
    if (pct >= 0.95) {
      rank = 'Future Nobel Laureate';
    } else if (pct >= 0.75) {
      rank = 'Junior Researcher';
    } else if (pct >= 0.5) {
      rank = 'Paid Intern (barely)';
    } else if (pct >= 0.25) {
      rank = 'Intern on Probation';
    }
    if (s.difficulty !== 'practice') {
      m.append(h('div', 'points good', `${s.total} / ${s.max}`));
      m.append(h('div', 'rank', rank));
    } else {
      m.append(h('div', 'sub', 'You know the drill now. Real cases have a 100-second timer.'));
    }
    const list = h('div', 'review-list');
    for (const o of s.outcomes) {
      const item = h('div', 'review-item');
      const left = h('div');
      left.append(h('div', '', o.title));
      const chipRow = h('div');
      chipRow.style.marginTop = '4px';
      chipRow.append(roomChip(o.answer));
      left.append(chipRow);
      item.append(left, h('div', 'pts', o.timedOut ? 'TIME' : `+${o.points}`));
      list.append(item);
    }
    m.append(list);
    const row = h('div', 'row');
    row.append(button('Main menu', 'secondary', onMenu), button(s.difficulty === 'practice' ? 'Start a real shift' : 'Play again', '', onAgain));
    m.append(row);
    this.openOverlay(m);
  }

  fired(reason: string, onAgain: () => void, onMenu: () => void): void {
    const letter = h('div', 'letter');
    letter.append(h('div', 'head', 'ST. SYNAPSE GENERAL HOSPITAL · DEPT. OF PSYCHOLOGY'));
    letter.append(h('p', '', 'Dear Intern,'));
    letter.append(h('p', '', reason));
    letter.append(h('p', '', 'Please return your lanyard, your ID badge, and the stapler you think nobody noticed.'));
    letter.append(h('p', 'sig', '- Dr. K. Mehra, Head of Research'));
    const stamp = h('div', 'stamp', 'FIRED');
    letter.append(stamp);
    const row = h('div', 'row');
    row.style.display = 'flex';
    row.style.gap = '10px';
    row.style.marginTop = '18px';
    const again = button('Beg for your job back', 'danger', onAgain);
    const menu = button('Main menu', 'secondary', onMenu);
    again.style.flex = '1';
    menu.style.flex = '1';
    row.append(menu, again);
    letter.append(row);
    const wrap = this.openOverlay(letter, 'fired');
    setTimeout(() => {
      stamp.classList.add('slam');
      setTimeout(() => {
        sfx.stamp();
        wrap.classList.add('shake');
      }, 300);
    }, 900);
  }

  pauseMenu(onResume: () => void, onQuit: () => void): void {
    const m = h('div', 'modal');
    m.append(h('h2', '', 'Paused'));
    m.append(h('div', 'sub', 'The timer is stopped. Take your time.'));
    const how = h('div', 'why');
    how.innerHTML =
      '<b>How to play</b><br>Tap or click the floor to walk. Tap the map to walk anywhere on it. Walk up to the patient and they will follow you. Walk into a room with them to scan.';
    m.append(how);
    const row = h('div', 'row');
    row.append(
      button('Quit to menu', 'secondary', () => {
        this.closeOverlay();
        onQuit();
      }),
      button('Resume', '', () => {
        this.closeOverlay();
        onResume();
      }),
    );
    m.append(row);
    this.openOverlay(m);
  }

  // ---------- menu ----------

  showMenu(onPlay: (d: Difficulty) => void, onPractice: () => void): void {
    this.hideMenu();
    const menu = h('div', 'menu');
    const logo = h('div', 'logo');
    const title = h('div', 'big');
    title.append(h('span', 'line', 'GRAND TEST AUTO'), h('span', 'line ver', '6.5'));
    logo.append(title);
    logo.append(h('div', 'tag', 'THE PSYCH INTERN SHIFT'));
    menu.append(logo);
    menu.append(
      h('div', 'how', 'Your boss briefs you on a patient. Find them, then walk them to the imaging room that answers the question. Three cases, 100 seconds each.'),
    );
    const diffs = h('div', 'diffs');
    for (const d of DIFFICULTY_ORDER) {
      const card = h('button', 'diff');
      card.append(h('div', 'name', DIFF_COPY[d].name), h('div', 'desc', DIFF_COPY[d].desc));
      const rooms = h('div', 'rooms');
      for (const id of Object.keys(ROOMS) as RoomId[]) {
        if (isRoomOpen(id, d)) {
          const s = h('span', '', ROOMS[id].short);
          s.style.background = ROOMS[id].color;
          rooms.append(s);
        }
      }
      card.append(rooms);
      card.addEventListener('click', () => {
        sfx.click();
        onPlay(d);
      });
      diffs.append(card);
    }
    menu.append(diffs);
    const row = h('div', 'menu-row');
    row.append(button('Practice round (no timer)', 'secondary', onPractice));
    menu.append(row);
    menu.append(h('div', 'how', 'Tap or click anywhere on the floor to walk. Keyboard players can also use WASD or the arrow keys.'));
    this.root.append(menu);
    this.menuEl = menu;
  }

  hideMenu(): void {
    this.menuEl?.remove();
    this.menuEl = null;
  }
}
