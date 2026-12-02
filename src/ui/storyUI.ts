import { sfx } from '../game/audio';
import { STORY_CHAPTERS } from '../game/catalog';
import type { GameStore } from '../game/store';
import type { StoryChapter } from '../game/types';
import type { GameScene3D } from '../scene/GameScene3D';

/**
 * Interactive 6-Chapter Cutscene Dialogue Director.
 * Pairs concise 2-3 line character dialogues with smooth 3D camera glides so players
 * immediately grasp both the narrative arc and their exact next gameplay goal.
 */
export class StoryUIController {
  private store: GameStore;
  private scene3d: GameScene3D;

  private overlayEl: HTMLDivElement;
  private avatarEl: HTMLElement;
  private badgeEl: HTMLElement;
  private speakerEl: HTMLElement;
  private roleEl: HTMLElement;
  private textEl: HTMLElement;
  private stepEl: HTMLElement;
  private nextBtn: HTMLButtonElement;
  private skipBtn: HTMLButtonElement;

  private activeChapter: StoryChapter | null = null;
  private lineIndex = 0;

  constructor(store: GameStore, scene3d: GameScene3D) {
    this.store = store;
    this.scene3d = scene3d;

    this.overlayEl = document.getElementById('cutscene-overlay') as HTMLDivElement;
    this.avatarEl = document.getElementById('cutscene-avatar') as HTMLElement;
    this.badgeEl = document.getElementById('cutscene-badge') as HTMLElement;
    this.speakerEl = document.getElementById('cutscene-speaker') as HTMLElement;
    this.roleEl = document.getElementById('cutscene-role') as HTMLElement;
    this.textEl = document.getElementById('cutscene-text') as HTMLElement;
    this.stepEl = document.getElementById('cutscene-step') as HTMLElement;
    this.nextBtn = document.getElementById('btn-cutscene-next') as HTMLButtonElement;
    this.skipBtn = document.getElementById('btn-cutscene-skip') as HTMLButtonElement;

    this.nextBtn.addEventListener('click', () => this.advance());
    this.skipBtn.addEventListener('click', () => this.finish());
  }

  public isOpen(): boolean {
    return this.activeChapter !== null;
  }

  public playChapter(chapter: StoryChapter, force = false) {
    if (!force && this.store.state.seenChapters.includes(chapter)) {
      return;
    }
    const def = STORY_CHAPTERS.find((c) => c.chapter === chapter);
    if (!def || def.dialogues.length === 0) return;

    this.activeChapter = chapter;
    this.lineIndex = 0;
    this.scene3d.focusChapter(def.cameraFocus);
    this.renderLine();
    this.overlayEl.hidden = false;
    document.querySelector('.scene-shell')?.classList.add('is-cutscene-open');
  }

  private renderLine() {
    if (this.activeChapter === null) return;
    const def = STORY_CHAPTERS.find((c) => c.chapter === this.activeChapter);
    if (!def) return;
    const line = def.dialogues[this.lineIndex];
    if (!line) {
      this.finish();
      return;
    }

    this.avatarEl.textContent = line.emoji;
    this.badgeEl.textContent = def.badge.replace(/\s+/g, ' ');
    this.speakerEl.textContent = line.speaker;
    this.roleEl.textContent = line.role;
    this.textEl.textContent = line.text;
    this.stepEl.textContent =
      def.dialogues.length > 1 ? `${this.lineIndex + 1} / ${def.dialogues.length}` : def.title;
    this.nextBtn.textContent = this.lineIndex >= def.dialogues.length - 1 ? 'Siap! 🚀' : 'Lanjut ▸';
  }

  private advance() {
    sfx.click();
    if (this.activeChapter === null) return;
    const def = STORY_CHAPTERS.find((c) => c.chapter === this.activeChapter);
    if (!def) return;
    this.lineIndex += 1;
    if (this.lineIndex >= def.dialogues.length) {
      this.finish();
    } else {
      this.renderLine();
    }
  }

  private finish() {
    sfx.click();
    if (this.activeChapter !== null) {
      this.store.markChapterSeen(this.activeChapter);
    }
    this.activeChapter = null;
    this.overlayEl.hidden = true;
    document.querySelector('.scene-shell')?.classList.remove('is-cutscene-open');
  }
}
