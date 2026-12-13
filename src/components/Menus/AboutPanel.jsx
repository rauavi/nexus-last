export function AboutPanel() {
  return (
    <div className="about">
      <p className="about__lead">
        Year 2189. Humanity's seven colonies are linked by a single deep-space network. Forty-one days
        ago, Meridian-4 went dark. Now a signal is pulsing from the heart of its abandoned capital,
        Halcyon City.
      </p>
      <p>
        You are a Pathfinder — an elite recon operative sent in alone to find the source. The city is
        not empty. Its machines are still running, and they are no longer taking orders.
      </p>

      <h3 className="settings__heading">Built with</h3>
      <ul className="chip-list">
        {['React', 'Three.js', 'React Three Fiber', 'Drei', 'Postprocessing', 'Zustand', 'Web Audio API', 'Vite'].map(
          (t) => (
            <li key={t} className="chip">
              {t}
            </li>
          )
        )}
      </ul>

      <h3 className="settings__heading">Assets</h3>
      <p>
        The city, signs, holograms and particles are generated procedurally in code. All sound is
        synthesised live in the browser. No third-party art or audio is used in this build.
      </p>

      <p className="about__fine">
        NEXUS: The Last Signal is an original portfolio project. All names, brands and characters are
        fictional.
      </p>
    </div>
  );
}
