/**
 * Implementasi manual struktur data Binary Min-Heap Priority Queue
 * untuk algoritma Uniform Cost Search (UCS).
 *
 * Setiap elemen yang dimasukkan dibandingkan berdasarkan fungsi `compare`
 * (default: properti `cost` terkecil berada di puncak heap).
 */
export class MinHeap {
  constructor(compare = (a, b) => a.cost - b.cost) {
    this._heap = [];
    this._compare = compare;
  }

  get size() {
    return this._heap.length;
  }

  isEmpty() {
    return this._heap.length === 0;
  }

  peek() {
    return this._heap.length > 0 ? this._heap[0] : null;
  }

  push(item) {
    this._heap.push(item);
    this._bubbleUp(this._heap.length - 1);
  }

  pop() {
    if (this._heap.length === 0) return null;
    if (this._heap.length === 1) return this._heap.pop();

    const minItem = this._heap[0];
    this._heap[0] = this._heap.pop();
    this._sinkDown(0);
    return minItem;
  }

  _bubbleUp(index) {
    let current = index;
    while (current > 0) {
      const parent = (current - 1) >> 1;
      if (this._compare(this._heap[current], this._heap[parent]) >= 0) {
        break;
      }
      this._swap(current, parent);
      current = parent;
    }
  }

  _sinkDown(index) {
    const length = this._heap.length;
    let current = index;

    while (true) {
      const left = (current << 1) + 1;
      const right = left + 1;
      let smallest = current;

      if (left < length && this._compare(this._heap[left], this._heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < length && this._compare(this._heap[right], this._heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === current) {
        break;
      }

      this._swap(current, smallest);
      current = smallest;
    }
  }

  _swap(i, j) {
    const temp = this._heap[i];
    this._heap[i] = this._heap[j];
    this._heap[j] = temp;
  }
}
