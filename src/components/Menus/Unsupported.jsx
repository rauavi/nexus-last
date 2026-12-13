/** Friendly fallback when the device can't run WebGL. */
export function Unsupported() {
  return (
    <div className="unsupported">
      <div className="eyebrow">Signal lost</div>
      <h1>NEXUS needs 3D graphics</h1>
      <p>
        This browser or device can't start WebGL, which the game uses to draw its 3D world. Try an up to
        date version of Chrome, Edge, Firefox or Safari, and make sure hardware acceleration is turned on.
      </p>
    </div>
  );
}
