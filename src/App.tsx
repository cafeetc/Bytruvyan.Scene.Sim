import { useEffect, useRef } from 'react';
import { initCoreEngine } from './engine/initCoreEngine';
import { initSaloonPerformance } from './engine/saloonPerformance';

export default function App() {
  const initializedRef = useRef(false);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const bridge = initCoreEngine();
    initSaloonPerformance(bridge);
  }, []);

  return (
    <>
      <aside id="control-panel" hidden aria-label="Boolean control algebra">
        <div className="line">
          <h2>FK / CONTROL PROFILE</h2>
          <button id="close-controls" type="button">
            Close
          </button>
        </div>
        <div className="note">
          Hard denial wins. Inherit is not false. Geometry and attachments cannot be disabled.
        </div>
        <fieldset>
          <legend>Scope</legend>
          <div className="line">
            <select id="scope" defaultValue="global">
              <option value="global">Rig</option>
              <option value="chain">Chain</option>
              <option value="joint">Joint</option>
              <option value="channel">Channel</option>
            </select>
            <select id="scope-target" />
            <select id="scope-channel" defaultValue="rotation">
              <option value="rotation">Rotation</option>
              <option value="bodyRotation">Body rotation</option>
              <option value="pin">Pin</option>
              <option value="rootX">Root X</option>
              <option value="rootY">Root Y</option>
            </select>
          </div>
          <div className="line">
            <label>
              Movement permission{' '}
              <select id="gate-edit" defaultValue="inherit">
                <option value="inherit">Inherit</option>
                <option value="true">Allow</option>
                <option value="false">Deny</option>
              </select>
            </label>
            <label>
              Mirror permission{' '}
              <select id="gate-mirror" defaultValue="inherit">
                <option value="inherit">Inherit</option>
                <option value="true">Allow</option>
                <option value="false">Deny</option>
              </select>
            </label>
          </div>
          <div className="line">
            <label>
              Hinge range{' '}
              <select id="policy-limit" defaultValue="inherit">
                <option value="inherit">Inherit</option>
                <option value="native">Original</option>
                <option value="hard">Hard (= Original)</option>
                <option value="soft">Soft</option>
                <option value="off">Off</option>
              </select>
            </label>
          </div>
          <div id="effective" className="note" />
          <div className="note">
            Limit choices affect ordinary hinges only. Closed collars, face, digits and reversible elbows retain their
            mechanical bounds.
          </div>
        </fieldset>
        <fieldset>
          <legend>Optional mechanical layers</legend>
          <div id="features" />
        </fieldset>
        <fieldset>
          <legend>Pose operations</legend>
          <div className="line">
            <button id="mirror" type="button">
              Mirror pose
            </button>
            <button id="export-pose" type="button">
              Export JSON
            </button>
            <button id="import-pose" type="button">
              Import JSON
            </button>
            <input type="file" id="pose-file" accept=".json,application/json" hidden />
            <button id="reset-profile" type="button">
              Reset controls
            </button>
          </div>
        </fieldset>
        <fieldset>
          <legend>Last transaction</legend>
          <pre id="trace">Ready.</pre>
          <button id="self-test" type="button">
            Run core checks
          </button>
          <pre id="test-results" hidden />
        </fieldset>
      </aside>

      <aside id="taffy-panel" hidden>
        <div>
          <b>TAFFY / WHOLE BODY</b>{' '}
          <button id="taffy-close" type="button">
            Close
          </button>
        </div>
        <p>
          Seeded FK targets. Tests never rewrite the rig. Finite tests restore the starting pose. Live Random →
          Refine tests yield to manual canvas input. Watch records manual posing independently.
        </p>
        <p>
          <label>
            <input id="taffy-correct" type="checkbox" defaultChecked /> Try bounded corrective candidates (experimental)
          </label>
        </p>
        <label>
          <input id="taffy-learning" type="checkbox" /> Adaptive learning (experimental)
        </label>{' '}
        <label>
          <input id="taffy-continuous" type="checkbox" /> Continuous posing (no minute hold)
        </label>{' '}
        <label>
          Drag response{' '}
          <select id="drag-response" defaultValue="8">
            <option value="8">Responsive / 8 ms</option>
            <option value="0">Full substeps</option>
          </select>
        </label>{' '}
        <label>
          <input id="taffy-routes" type="checkbox" /> Contact failure memory (experimental)
        </label>
        <p>
          When Adaptive learning is enabled, skips previously failed contact routes only while the exact lower-body
          configuration is unchanged. Does not release pins or change manual posing.
        </p>{' '}
        <label>
          <input id="taffy-predictive" type="checkbox" /> Predictive support (experimental)
        </label>
        <p>
          Tries up to two bounded support routes without rendering rejected candidates. Retains fixed support and
          rejects alternatives that increase target error. Off by default.
        </p>
        <label>
          <input id="taffy-inheritance" type="checkbox" /> Contact travel + vertical reach (experimental)
        </label>{' '}
        <label>
          <input id="taffy-path" type="checkbox" /> Sampled path validation
        </label>{' '}
        <button id="pose-clean" type="button">
          Optimize pose
        </button>
        <button id="taffy-run" type="button">
          Run finite test
        </button>
        <details id="learning-memory">
          <summary>Learning memory</summary>
          <button id="learning-save" type="button">
            Save locally
          </button>
          <button id="learning-load" type="button">
            Load saved
          </button>
          <button id="learning-clear" type="button">
            Clear
          </button>
          <span id="learning-note" role="status" />
        </details>
        <button id="endless-restore" type="button" disabled>
          Stop &amp; restore
        </button>
        <p id="endless-status" role="status">
          Live: one seeded target per minute, or continuous posing when enabled. Learning ranks near-equivalent routes
          without changing anatomy. Export retains strategy evidence. Stop retains the pose; Stop &amp; restore returns
          to the starting pose.
        </p>
        <button id="taffy-export" type="button" disabled>
          Export audit JSON
        </button>
        <button id="taffy-checks" type="button">
          Run stance checks
        </button>
        <pre id="taffy-result">Ready.</pre>
      </aside>

      <section id="taffy-hud" hidden aria-label="Taffy canvas wheel">
        <div id="taffy-wheel-core">
          <div className="hud-fields">
            <label>
              Seed <input id="taffy-seed" type="number" defaultValue={42} step={1} />
            </label>{' '}
            <button id="taffy-random" type="button" title="Choose a new seed">
              Seed ↻
            </button>{' '}
            <label>
              Poses <input id="taffy-count" type="number" min={1} max={40} defaultValue={8} />
            </label>
          </div>
          <details id="taffy-json">
            <summary id="taffy-json-short">JSON: {'{}'}</summary>
            <pre id="taffy-json-full">{'{}'}</pre>
          </details>
          <div className="hud-play">
            <button id="rr-once" type="button" title="Generate and refine a seeded pose">
              Random → Refine
            </button>
            <button id="endless-run" type="button" title="Start seeded live poses, one target per minute">
              Play
            </button>
            <button id="taffy-stop" type="button" disabled>
              Stop
            </button>
            <button id="taffy-hud-watch" type="button">
              Watch ON
            </button>
            <button id="taffy-hud-hide" type="button" title="Hide canvas controls">
              Hide
            </button>
          </div>
          <div id="taffy-hud-status" aria-live="polite">
            Ready
          </div>
        </div>
      </section>

      <div id="stage-wrap">
        <div id="pintertitle" />
        <svg
          id="stage"
          tabIndex={0}
          viewBox="100 350 1448 1400"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Interactive forward kinematics puppet"
        >
          <g id="reference-planes" pointerEvents="none" aria-label="Ground and vertical planes" />
          <g id="body" />
          <g id="handles" />
          <circle id="pin-ring" className="pin-ring" r="17" />
          <g id="reset-labels" pointerEvents="none" shapeRendering="crispEdges">
            <g id="project-title" role="img" aria-label="Name." transform="translate(751.5 386)">
              <title>Name.</title>
              <path d="M0 0h5v5h-5z M20 0h5v5h-5z M0 5h5v5h-5z M5 5h5v5h-5z M20 5h5v5h-5z M0 10h5v5h-5z M10 10h5v5h-5z M20 10h5v5h-5z M0 15h5v5h-5z M15 15h5v5h-5z M20 15h5v5h-5z M0 20h5v5h-5z M20 20h5v5h-5z M0 25h5v5h-5z M20 25h5v5h-5z M0 30h5v5h-5z M20 30h5v5h-5z M35 10h5v5h-5z M40 10h5v5h-5z M45 10h5v5h-5z M50 15h5v5h-5z M35 20h5v5h-5z M40 20h5v5h-5z M45 20h5v5h-5z M50 20h5v5h-5z M30 25h5v5h-5z M50 25h5v5h-5z M35 30h5v5h-5z M40 30h5v5h-5z M45 30h5v5h-5z M50 30h5v5h-5z M60 10h5v5h-5z M65 10h5v5h-5z M75 10h5v5h-5z M60 15h5v5h-5z M70 15h5v5h-5z M80 15h5v5h-5z M60 20h5v5h-5z M70 20h5v5h-5z M80 20h5v5h-5z M60 25h5v5h-5z M70 25h5v5h-5z M80 25h5v5h-5z M60 30h5v5h-5z M70 30h5v5h-5z M80 30h5v5h-5z M95 10h5v5h-5z M100 10h5v5h-5z M105 10h5v5h-5z M90 15h5v5h-5z M110 15h5v5h-5z M90 20h5v5h-5z M95 20h5v5h-5z M100 20h5v5h-5z M105 20h5v5h-5z M110 20h5v5h-5z M90 25h5v5h-5z M95 30h5v5h-5z M100 30h5v5h-5z M105 30h5v5h-5z M130 25h5v5h-5z M130 30h5v5h-5z" />
            </g>
            <g id="true-label" fill="#80519a" role="img" aria-label="TRUE" transform="translate(636 527)">
              <title>TRUE</title>
              <path d="M0 0h4v4h-4z M4 0h4v4h-4z M8 0h4v4h-4z M12 0h4v4h-4z M16 0h4v4h-4z M8 4h4v4h-4z M8 8h4v4h-4z M8 12h4v4h-4z M8 16h4v4h-4z M8 20h4v4h-4z M8 24h4v4h-4z M24 0h4v4h-4z M28 0h4v4h-4z M32 0h4v4h-4z M36 0h4v4h-4z M24 4h4v4h-4z M40 4h4v4h-4z M24 8h4v4h-4z M40 8h4v4h-4z M24 12h4v4h-4z M28 12h4v4h-4z M32 12h4v4h-4z M36 12h4v4h-4z M24 16h4v4h-4z M32 16h4v4h-4z M24 20h4v4h-4z M36 20h4v4h-4z M24 24h4v4h-4z M40 24h4v4h-4z M48 0h4v4h-4z M64 0h4v4h-4z M48 4h4v4h-4z M64 4h4v4h-4z M48 8h4v4h-4z M64 8h4v4h-4z M48 12h4v4h-4z M64 12h4v4h-4z M48 16h4v4h-4z M64 16h4v4h-4z M48 20h4v4h-4z M64 20h4v4h-4z M52 24h4v4h-4z M56 24h4v4h-4z M60 24h4v4h-4z M72 0h4v4h-4z M76 0h4v4h-4z M80 0h4v4h-4z M84 0h4v4h-4z M88 0h4v4h-4z M72 4h4v4h-4z M72 8h4v4h-4z M72 12h4v4h-4z M76 12h4v4h-4z M80 12h4v4h-4z M84 12h4v4h-4z M72 16h4v4h-4z M72 20h4v4h-4z M72 24h4v4h-4z M76 24h4v4h-4z M80 24h4v4h-4z M84 24h4v4h-4z M88 24h4v4h-4z" />
            </g>
            <g id="false-label" fill="#3ca360" role="img" aria-label="FALSE" transform="translate(908 527)">
              <title>FALSE</title>
              <path d="M0 0h4v4h-4z M4 0h4v4h-4z M8 0h4v4h-4z M12 0h4v4h-4z M16 0h4v4h-4z M0 4h4v4h-4z M0 8h4v4h-4z M0 12h4v4h-4z M4 12h4v4h-4z M8 12h4v4h-4z M12 12h4v4h-4z M0 16h4v4h-4z M0 20h4v4h-4z M0 24h4v4h-4z M28 0h4v4h-4z M32 0h4v4h-4z M36 0h4v4h-4z M24 4h4v4h-4z M40 4h4v4h-4z M24 8h4v4h-4z M40 8h4v4h-4z M24 12h4v4h-4z M28 12h4v4h-4z M32 12h4v4h-4z M36 12h4v4h-4z M40 12h4v4h-4z M24 16h4v4h-4z M40 16h4v4h-4z M24 20h4v4h-4z M40 20h4v4h-4z M24 24h4v4h-4z M40 24h4v4h-4z M48 0h4v4h-4z M48 4h4v4h-4z M48 8h4v4h-4z M48 12h4v4h-4z M48 16h4v4h-4z M48 20h4v4h-4z M48 24h4v4h-4z M52 24h4v4h-4z M56 24h4v4h-4z M60 24h4v4h-4z M64 24h4v4h-4z M76 0h4v4h-4z M80 0h4v4h-4z M84 0h4v4h-4z M88 0h4v4h-4z M72 4h4v4h-4z M72 8h4v4h-4z M76 12h4v4h-4z M80 12h4v4h-4z M84 12h4v4h-4z M88 16h4v4h-4z M88 20h4v4h-4z M72 24h4v4h-4z M76 24h4v4h-4z M80 24h4v4h-4z M84 24h4v4h-4z M96 0h4v4h-4z M100 0h4v4h-4z M104 0h4v4h-4z M108 0h4v4h-4z M112 0h4v4h-4z M96 4h4v4h-4z M96 8h4v4h-4z M96 12h4v4h-4z M100 12h4v4h-4z M104 12h4v4h-4z M108 12h4v4h-4z M96 16h4v4h-4z M96 20h4v4h-4z M96 24h4v4h-4z M100 24h4v4h-4z M104 24h4v4h-4z M108 24h4v4h-4z M112 24h4v4h-4z" />
            </g>
          </g>
        </svg>
      </div>

      <section id="touch-dock" aria-label="Touch posing controls">
        <div id="touch-tools">
          <button type="button" data-mode="normal" aria-pressed="true">
            Balance
          </button>
          <button type="button" data-mode="shift" aria-pressed="false">
            Move / Shift
          </button>
          <button type="button" data-mode="left" aria-pressed="false">
            Plant L
          </button>
          <button type="button" data-mode="right" aria-pressed="false">
            Plant R
          </button>
          <button type="button" id="touch-fluid" aria-pressed="false">
            Fluid OFF
          </button>
          <button type="button" id="touch-layer" aria-pressed="false">
            Layers
          </button>
          <button type="button" id="touch-home">
            Home XY
          </button>
          <button type="button" id="touch-json">
            JSON
          </button>
          <button type="button" id="touch-png">
            PNG
          </button>
          <button type="button" id="touch-white">
            White PNG
          </button>
          <button type="button" id="touch-fit">
            Fit
          </button>
          <button type="button" id="touch-undo">
            Undo
          </button>
          <button type="button" id="touch-redo">
            Redo
          </button>
          <span id="touch-hint" role="status">
            Drag joints. Hold arrows to pose. Balance mode: up/down stance, left/right torso. Long-press the canvas,
            then release, to copy a transparent PNG.
          </span>
        </div>
        <div id="touch-pad" aria-label="Direction controls">
          <button type="button" data-key="ArrowUp" aria-label="Up">
            ↑
          </button>
          <button type="button" data-key="ArrowLeft" aria-label="Left">
            ←
          </button>
          <button type="button" data-key="ArrowDown" aria-label="Down">
            ↓
          </button>
          <button type="button" data-key="ArrowRight" aria-label="Right">
            →
          </button>
        </div>
      </section>

      <footer
        tabIndex={0}
        aria-label="Scrollable posing instructions"
        title="Boolean Bones use green/purple; Boolean Detectors show the transition through grey."
      >
        Drag to pose. Hover over overlapping limbs to reveal hidden artwork; hold over three or more layers to cycle
        through them.
      </footer>

      <div id="capture-notice" hidden>
        <span id="capture-message" role="status" aria-live="polite" />
        <button id="capture-save" hidden type="button">
          Save file
        </button>
      </div>

      <div id="mc-deck" hidden />
      <div id="mc-dock" hidden aria-hidden="true" />

      <section id="mc" hidden aria-label="Mechanical Compass" data-state="expanded">
        <button id="mc-bubble" type="button" title="Restore Mechanical Compass" aria-label="Restore Mechanical Compass">
          ◎
        </button>
        <div id="mc-wheel">
          <div id="mc-dir" aria-label="Directional ring">
            <span className="mc-dir-n">▲</span>
            <span className="mc-dir-s">▼</span>
            <span className="mc-dir-w">◀</span>
            <span className="mc-dir-e">▶</span>
          </div>
          <div id="mc-rim" title="Drag exposed ring to rotate selected joint" aria-label="Rotation ring" />
          <div id="mc-center">
            <select id="mc-page" aria-label="Compass instrument" defaultValue="balance">
              <option value="balance">Balance</option>
              <option value="toggles">Toggles</option>
              <option value="contact">Contact</option>
              <option value="weights">Weights</option>
              <option value="facing">Facing</option>
              <option value="taffy">Taffy</option>
            </select>
            <div id="mc-view" />
          </div>
          <button id="mc-grip" type="button" title="Move compass" aria-label="Move compass">
            ✥
          </button>
          <button id="mc-mini" type="button" title="Minimize" aria-label="Minimize compass">
            −
          </button>
          <button id="mc-hide" type="button" title="Hide" aria-label="Hide compass">
            ×
          </button>
          <button id="mc-size" type="button" title="Drag to resize; tap to cycle size" aria-label="Resize compass">
            ↔
          </button>
        </div>
      </section>

      <section id="perform" aria-label="Performance studio">
        <div className="line ptab-bar">
          <strong>BYTRUVYUS / STAGE</strong>
          <div className="ptabs" role="tablist" aria-label="Menu tabs">
            <button
              id="ptab-anim"
              type="button"
              role="tab"
              aria-selected="true"
              aria-controls="ptabpanel-anim"
            >
              Animation
            </button>
            <button
              id="ptools"
              type="button"
              role="tab"
              aria-selected="false"
              aria-controls="ptabpanel-rig"
            >
              Rig
            </button>
          </div>
          <span id="pstatus" />
          <button id="pstage" type="button" aria-pressed="false">
            Blank page
          </button>
          <button
            id="pgray"
            type="button"
            aria-pressed="true"
            data-filter-mode="false-gray"
            title="Filter: False Grayscale (subtle slate with faint green & purple undertones). Click for Full Gray."
          >
            False gray
          </button>
          <button id="pclean" type="button" aria-pressed="false">
            Clean view
          </button>
        </div>
        <div id="ptabpanel-anim" role="tabpanel" aria-labelledby="ptab-anim">
          <div id="pframes" aria-label="Animation frames" />
          <div className="line">
            <button id="prec" type="button" aria-pressed="false">
              Record
            </button>
            <button id="pplay" type="button" aria-pressed="false">
              Play
            </button>
            <button id="pprev" type="button">
              −1
            </button>
            <button id="pnext" type="button">
              +1
            </button>
            <button id="pkey" type="button">
              TRUE
            </button>
            <button id="pgreen" type="button">
              Save pose
            </button>
            <button id="ponion" type="button" aria-pressed="false">
              Onion
            </button>
            <button id="pundo" type="button" disabled>
              Undo
            </button>
            <button id="predo" type="button" disabled>
              Redo
            </button>
          </div>
          <div className="line">
            <label>
              FPS{' '}
              <select id="pfps" defaultValue="12">
                <option value="6">6</option>
                <option value="8">8</option>
                <option value="12">12</option>
                <option value="24">24</option>
                <option value="30">30</option>
              </select>
            </label>
            <label>
              Frames <input id="pcount" type="number" min={2} max={240} defaultValue={24} />
            </label>
            <label>
              Rate{' '}
              <select id="prate" defaultValue="1">
                <option value="1">1×</option>
                <option value="0.5">½×</option>
                <option value="0.25">¼×</option>
                <option value="0">Step</option>
              </select>
            </label>
            <label>
              <input id="ploop" type="checkbox" defaultChecked /> Loop
            </label>
            <label title="Interpolate in-between frames between keys (uncheck to hold keyframes)">
              <input id="ptween" type="checkbox" defaultChecked /> Interpolate
            </label>
            <span id="pmessage" role="status" />
          </div>
          <details>
            <summary>Stage / sample projection</summary>
            <div className="line">
              <label>
                In <input id="pinstart" type="number" step="0.033367" min={0} max={1.217} defaultValue={0} />
              </label>
              <label>
                Out <input id="pinend" type="number" step="0.033367" min={0.033} max={1.25} defaultValue={0.9} />
              </label>
              <button id="pfull" type="button">
                Full clip
              </button>
              <button id="pcut" type="button">
                Stray-person cut
              </button>
              <button id="pmarks" type="button" aria-pressed="false">
                Regions
              </button>
              <button id="pupload" type="button" title="Upload stage video or image and match menu palette">
                Upload stage
              </button>
              <input id="pmediafile" type="file" accept="video/*,image/*" hidden />
            </div>
            <div id="pguide">
              Original 576 × 448 footage; suggested cut at 0.90 s. Bar, lower wall/floor and towel annotations are
              editable reference guides, not automatic segmentation.
            </div>
            <div className="line">
              <label>
                Bar boundary <input id="pbar" type="range" min={0} max={448} defaultValue={215} />
              </label>
              <label>
                Floor boundary <input id="pfloor" type="range" min={0} max={448} defaultValue={416} />
              </label>
              <label>
                Towel X <input id="ptx" type="number" min={0} max={576} defaultValue={192} />
              </label>
              <label>
                Y <input id="pty" type="number" min={0} max={448} defaultValue={218} />
              </label>
              <label>
                W <input id="ptw" type="number" min={1} max={576} defaultValue={102} />
              </label>
              <label>
                H <input id="pth" type="number" min={1} max={448} defaultValue={145} />
              </label>
            </div>
            <div id="pnotes">
              <label>
                Intertitle
                <textarea id="ptitle" placeholder="On-screen text" />
              </label>
              <label>
                Production notes
                <textarea id="pnotetext" placeholder="Shot / scene notes" />
              </label>
            </div>
          </details>
          <details>
            <summary>Performance takes / project</summary>
            <div className="line">
              <select id="ptakes" aria-label="Recorded takes" />
              <button id="papply" type="button" disabled>
                Use take
              </button>
              <button id="psmooth" type="button">
                Preview cleanup
              </button>
              <button id="pdiscard" type="button" disabled>
                Discard preview
              </button>
              <button id="pcommit" type="button" disabled>
                Commit cleanup
              </button>
              <button id="pseam" type="button">
                Check seam
              </button>
            </div>
            <div className="line">
              <button id="pexport" type="button">
                Export project JSON
              </button>
              <button id="pimport" type="button">
                Import project
              </button>
              <input id="pfile" type="file" accept=".json,application/json" hidden />
              <button id="pselftest" type="button">
                Run checks
              </button>
            </div>
            <div id="presults" />
            <p id="pguide2">
              Full native snapshots preserve joint, hinge, pin, profile and detector state. Takes remain independent;
              cleanup is preview-only until committed. Walk Maker remains hidden. Rig is the original native predictive
              FK editor, not a second skeleton.
            </p>
          </details>
        </div>
        <div id="ptabpanel-rig" role="tabpanel" aria-labelledby="ptools" hidden>
          <header>
            <div id="toolbar-tools">
              <button id="mc-open" type="button" aria-pressed="false" title="Show or hide Mechanical Compass">
                ◎ Compass
              </button>
              <strong>BYTRUVYUS / FK</strong>
              <label htmlFor="pin">Pin</label>
              <select id="pin" aria-label="Exclusive anchor" defaultValue="pelvis">
                <option value="pelvis">Navel</option>
                <option value="footL">Left ankle</option>
                <option value="footR">Right ankle</option>
                <option value="toeL">Left toe</option>
                <option value="toeR">Right toe</option>
              </select>
              <label htmlFor="joint">Joint</label>
              <select id="joint" />
              <label htmlFor="angle">Angle</label>
              <input id="angle" type="number" step="0.25" aria-label="Local angle in degrees" />
              <span>°</span>
              <span id="elbow-role" hidden aria-live="polite" />
              <button id="ik-global" type="button" aria-pressed="true" title="Turn all IK corrections on or off">
                IK: ON
              </button>
              <button id="ik-joint" type="button" aria-pressed="true" title="Turn IK on or off for the selected joint">
                Joint IK: ON
              </button>
              <button id="reset" type="button">
                Reset
              </button>
              <button id="fit" type="button">
                Full body
              </button>
              <span id="history">
                <button id="undo" type="button" title="Undo pose or policy edit" disabled>
                  Undo
                </button>
                <button id="redo" type="button" title="Redo" disabled>
                  Redo
                </button>
              </span>
              <button
                id="fluid-toggle"
                type="button"
                aria-pressed="false"
                title="Space toggles fluid FK and automatic contact release"
              >
                Fluid FK: OFF
              </button>
              <button id="mirror-top" type="button" title="Mirror current pose (Tab)">
                Mirror
              </button>
              <span id="status" role="status" />
            </div>
            <div id="toolbar-right">
              <button id="taffy-open" type="button" aria-expanded="false">
                TAFFY
              </button>
              <button id="controls" type="button" aria-expanded="false">
                Rules
              </button>
            </div>
          </header>
        </div>
      </section>
    </>
  );
}
