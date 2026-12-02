import './ride-cover.css';

/** The start screen and home card share the same Kyiv scene and wheelie sprite. */
export function RideCover() {
  return (
    <div className="ride-cover" aria-hidden="true">
      <div className="ride-cover-sky" />
      <div className="ride-cover-road" />
      <div className="ride-cover-patrol" />
      <div className="ride-cover-rider" />
    </div>
  );
}
