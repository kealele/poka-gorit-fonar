/** Точка штриха в экранных (игровых) координатах. t — время в мс (performance.now / event.timeStamp). */
export interface Point {
  x: number;
  y: number;
  t?: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
