import Link from "next/link";
import { FEATURES } from "../../lib/site";

/** The six features, large, as the last thing before the closing band. */
export function FeatureList() {
  return (
    <section className="wrap sec features" aria-labelledby="features-title">
      <div className="lab" id="features-title">
        Features
      </div>
      <nav className="more" aria-labelledby="features-title">
        {FEATURES.map((f) => (
          <Link key={f.href} href={f.href}>
            {f.name}
          </Link>
        ))}
      </nav>
    </section>
  );
}
