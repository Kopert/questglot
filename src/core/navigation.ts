/** Which capture is on screen. Follows new captures only while the newest one is shown. */
export class Navigation {
  #index = -1;
  #count = 0;

  get index(): number {
    return this.#index;
  }

  get count(): number {
    return this.#count;
  }

  get followsNewest(): boolean {
    return this.#index === this.#count - 1;
  }

  added(count: number): void {
    const follow = this.followsNewest;
    this.#count = count;
    if (follow) this.#index = count - 1;
  }

  removed(index: number, count: number): void {
    this.#count = count;
    if (index < this.#index || this.#index >= count) this.#index -= 1;
  }

  /** Back to a capture that turned out not to be gone. */
  putBack(index: number, count: number): void {
    this.#count = count;
    this.#index = index;
  }

  previous(): void {
    this.#index = Math.max(this.#index - 1, Math.min(0, this.#count - 1));
  }

  next(count: number): void {
    this.#count = count;
    this.#index = Math.min(this.#index + 1, count - 1);
  }
}
