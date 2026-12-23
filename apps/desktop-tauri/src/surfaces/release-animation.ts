/**
 * Cancels an animation for good. WebKit keeps an animation, its element and
 * its styles alive for as long as it has a timeline, even once cancelled, so
 * one started per lyric line would pile up until the page closes.
 */
export function releaseAnimation(animation: Animation) {
  animation.cancel();
  // Reflect.set, because assigning throws in webviews where it is read-only.
  Reflect.set(animation, 'timeline', null);
}
