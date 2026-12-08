
import { useEffect } from "react";
import "./AboutPage.css";

const products = [
  {
    number: "01",
    name: "ARQLIQUE Academics",
    category: "INSTITUTIONAL MANAGEMENT",
    description:
      "A central academic administration and institutional-management platform for schools, colleges and universities. Manage institutional operations, people, academic administration, facilities and institutional identity.",
    features: ["Institution management", "Student and staff administration", "Academic operations"],
    tone: "violet",
  },
  {
    number: "02",
    name: "ARQLIQUE Learn",
    category: "LEARNING & KNOWLEDGE",
    description:
      "An independent learning and knowledge-production ecosystem where people can create courses, publish learning materials, participate in live classes and develop their knowledge.",
    features: ["Course creation and publishing", "Live learning", "Learning resources"],
    tone: "blue",
  },
  {
    number: "03",
    name: "ARQLIQUE Assess",
    category: "EXAMINATIONS & ASSESSMENT",
    description:
      "A computer-based testing and examination management system for individuals, organisations and institutions. It supports the creation, delivery and administration of assessments.",
    features: ["Computer-based testing", "Examination management", "Assessment administration"],
    tone: "orange",
  },
  {
    number: "04",
    name: "ARQLIQUE Verify",
    category: "DIGITAL CREDENTIALS",
    description:
      "A digital credential platform for creating, issuing, managing and verifying certificates, badges, awards, qualifications and other achievements.",
    features: ["Credential creation", "Digital certificates", "Credential verification"],
    tone: "cyan",
  },
  {
    number: "05",
    name: "ARQLIQUE Arcade",
    category: "AI & CREATIVE ASSISTANCE",
    description:
      "An AI-powered assistant that supports creative and knowledge-based workflows across the ARQLIQUE ecosystem, helping users research, develop ideas and work with approved product capabilities.",
    features: ["AI assistance", "Research and explanations", "Creative workflows"],
    tone: "pink",
  },
  {
    number: "06",
    name: "ARQLIQUE Trivia",
    category: "EDUCATIONAL MARKETPLACE",
    description:
      "An educational materials marketplace and resource library where people can discover, access and distribute learning materials through supported access and purchasing models.",
    features: ["Educational resources", "Digital materials marketplace", "Flexible access models"],
    tone: "yellow",
  },
  {
    number: "07",
    name: "ARQLIQUE Studio",
    category: "CREATIVE WORKSPACE",
    description:
      "A creative workspace within the ARQLIQUE ecosystem, designed to support creative work and the development of digital projects.",
    features: ["Creative workspace", "Digital project development", "Ecosystem connectivity"],
    tone: "purple",
  },
  {
    number: "08",
    name: "ARQLIQUE Nest",
    category: "WORKSPACE & DIGITAL INFRASTRUCTURE",
    description:
      "A workspace and digital infrastructure product within ARQLIQUE, supporting the ecosystem's connected workspace and web experiences.",
    features: ["Workspace infrastructure", "Digital environments", "Web ecosystem support"],
    tone: "green",
  },
  {
    number: "09",
    name: "ARQLIQUE TEHRA",
    category: "ARQLIQUE ECOSYSTEM",
    description:
      "A dedicated product within the ARQLIQUE ecosystem, contributing to the wider collection of connected digital experiences and services.",
    features: ["Dedicated ARQLIQUE product", "Connected ecosystem experience"],
    tone: "red",
  },
  {
    number: "10",
    name: "ARQLIQUEPAY",
    category: "PAYMENTS & COMMERCE",
    description:
      "The payment and commerce component of ARQLIQUE, supporting product billing, user payments, institutional payments and related financial transactions.",
    features: ["Payments", "Billing", "Institutional transactions"],
    tone: "lime",
  },
  {
    number: "11",
    name: "ARQLIQUE Web Services",
    category: "API & DEVELOPER SERVICES",
    description:
      "A service environment for managing API access, credentials, permissions, scopes and usage across supported ARQLIQUE web services.",
    features: ["API management", "Access keys and scopes", "Usage management"],
    tone: "indigo",
  },
  {
    number: "12",
    name: "ARQLIQUE Web Integration",
    category: "WEBSITE CREATION & PUBLISHING",
    description:
      "A website creation and publishing product that enables users to establish digital projects, organise their pages and media, manage navigation and publish websites.",
    features: ["Website projects", "Pages and media", "Website publishing"],
    tone: "teal",
  },
  {
    number: "13",
    name: "ARQLIQUE Trailer",
    category: "COMMUNICATION & NOTIFICATIONS",
    description:
      "A communication and notification product supporting the delivery of messages through available communication channels and ARQLIQUE ecosystem services.",
    features: ["Notifications", "Communication workflows", "Messaging support"],
    tone: "gold",
  },
];

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "ARQLIQUE",
  url: "https://arqlique.vercel.app/",
  logo: "https://arqlique.vercel.app/Glossy%20Arqlique%20App%20Icon.jpg",
  description:
    "ARQLIQUE is a connected digital technology ecosystem bringing together products and services for education, assessment, credentials, creativity, commerce, communication and digital experiences.",
};

const websiteSchema = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "ARQLIQUE",
  alternateName: "ARQLIQUE",
  url: "https://arqlique.vercel.app/",
};

function setMeta(
  attribute: "name" | "property",
  key: string,
  content: string
) {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${key}"]`
  );

  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }

  element.content = content;
}

function setStructuredData(id: string, data: object) {
  let script = document.getElementById(id) as HTMLScriptElement | null;

  if (!script) {
    script = document.createElement("script");
    script.id = id;
    script.type = "application/ld+json";
    document.head.appendChild(script);
  }

  script.textContent = JSON.stringify(data);
}

export default function AboutPage() {
  useEffect(() => {
    const previousTitle = document.title;
    const canonicalUrl = `${window.location.origin}/about`;
    const previousCanonical =
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]');

    const originalCanonicalHref = previousCanonical?.href;

    document.title =
      "About ARQLIQUE | Connected Digital Products & Services";

    setMeta(
      "name",
      "description",
      "Discover ARQLIQUE: a connected digital ecosystem offering products for education, learning, examinations, digital credentials, AI assistance, creative work, payments, websites and communication."
    );

    setMeta(
      "name",
      "keywords",
      "ARQLIQUE, about ARQLIQUE, ARQLIQUE products, ARQLIQUE Academics, ARQLIQUE Learn, ARQLIQUE Assess, ARQLIQUE Verify, ARQLIQUE Arcade, ARQLIQUE Trivia, ARQLIQUE Studio, ARQLIQUE Nest, ARQLIQUE TEHRA, ARQLIQUEPAY, ARQLIQUE Web Services, ARQLIQUE Web Integration, ARQLIQUE Trailer"
    );

    setMeta("name", "robots", "index, follow, max-image-preview:large");
    setMeta("name", "theme-color", "#080912");

    setMeta(
      "property",
      "og:title",
      "About ARQLIQUE | Built for What's Next"
    );
    setMeta(
      "property",
      "og:description",
      "Explore the ARQLIQUE ecosystem and discover the digital products and services bringing education, creativity, technology and commerce together."
    );
    setMeta("property", "og:type", "website");
    setMeta("property", "og:url", canonicalUrl);
    setMeta(
      "property",
      "og:image",
      "https://arqlique.vercel.app/Glossy%20Arqlique%20App%20Icon.jpg"
    );

    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", "About ARQLIQUE");
    setMeta(
      "name",
      "twitter:description",
      "Discover the ARQLIQUE digital ecosystem."
    );
    setMeta(
      "name",
      "twitter:image",
      "https://arqlique.vercel.app/Glossy%20Arqlique%20App%20Icon.jpg"
    );

    let canonical = previousCanonical;

    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }

    canonical.href = canonicalUrl;

    setStructuredData("arqlique-organization-schema", organizationSchema);
    setStructuredData("arqlique-website-schema", websiteSchema);

    return () => {
      document.title = previousTitle;

      const currentCanonical =
        document.querySelector<HTMLLinkElement>('link[rel="canonical"]');

      if (currentCanonical) {
        if (originalCanonicalHref) {
          currentCanonical.href = originalCanonicalHref;
        } else {
          currentCanonical.remove();
        }
      }

      document
        .getElementById("arqlique-organization-schema")
        ?.remove();

      document.getElementById("arqlique-website-schema")?.remove();
    };
  }, []);

  return (
    <main className="about-page">
      <div className="about-background-glow about-glow-one" />
      <div className="about-background-glow about-glow-two" />

      <header className="about-header">
        <a className="about-brand" href="/" aria-label="ARQLIQUE home">
          <img
            src="/Glossy%20Arqlique%20App%20Icon.jpg"
            alt="ARQLIQUE logo"
            className="about-brand-logo"
          />
          <span className="about-brand-name">ARQLIQUE</span>
        </a>

        <nav className="about-navigation" aria-label="Main navigation">
          <a href="#about">About</a>
          <a href="#ecosystem">Our ecosystem</a>
          <a href="/updates">Updates &amp; Blog</a>
        </nav>

        <a className="about-header-button" href="/download">
          Explore ARQLIQUE <span aria-hidden="true">↗</span>
        </a>
      </header>

      <section className="about-hero" id="about">
        <div className="about-hero-content">
          <div className="about-eyebrow">
            <span className="about-eyebrow-dot" />
            INTRODUCING ARQLIQUE
          </div>

          <h1>
            One ecosystem.
            <br />
            <span>Possibilities without limits.</span>
          </h1>

          <p className="about-hero-description">
            A connected digital ecosystem bringing education, creativity,
            technology, commerce and digital experiences together.
            Built to help people and organisations do more through
            purposeful technology.
          </p>

          <div className="about-hero-actions">
            <a href="/download" className="about-primary-button">
              Discover our products <span aria-hidden="true">↗</span>
            </a>
            <a href="/" className="about-secondary-button">
              Go to dashboard <span aria-hidden="true">→</span>
            </a>
          </div>

          <div className="about-hero-caption">
            <span className="about-caption-line" />
            BUILT FOR WHAT&apos;S NEXT
          </div>
        </div>

        <div className="about-hero-visual" aria-label="ARQLIQUE brand identity">
          <div className="about-orbit orbit-outer" />
          <div className="about-orbit orbit-inner" />
          <div className="about-orbit orbit-small" />

          <div className="about-hero-logo-wrap">
            <img
              src="/Glossy%20Arqlique%20App%20Icon.jpg"
              alt="ARQLIQUE"
              className="about-hero-logo"
            />
          </div>

          <div className="about-floating-label floating-label-top">
            <span className="floating-label-dot" />
            CONNECTED TECHNOLOGY
          </div>

          <div className="about-floating-label floating-label-bottom">
            BUILT FOR WHAT&apos;S NEXT
          </div>
        </div>

        <div className="about-hero-bottom">
          <span>INDEPENDENT PRODUCTS</span>
          <span className="about-hero-bottom-line" />
          <span>ONE CONNECTED ECOSYSTEM</span>
        </div>
      </section>

      <section className="about-intro section-container">
        <div className="about-section-label">
          <span>01</span> / WHAT IS ARQLIQUE?
        </div>

        <div className="about-intro-grid">
          <h2>
            Technology should
            <br />
            <span>bring things together.</span>
          </h2>

          <div className="about-intro-copy">
            <p>
              ARQLIQUE is a digital technology ecosystem built around
              connected products and services. It brings different areas
              of modern digital life into one wider environment.
            </p>
            <p>
              From managing educational institutions and creating learning
              experiences to conducting examinations, verifying credentials,
              building websites and supporting digital commerce, ARQLIQUE
              develops focused products designed to solve meaningful needs.
            </p>
            <p>
              Each product has its own purpose. Together, they contribute
              to a broader ecosystem designed for individuals, creators,
              learners, businesses and institutions.
            </p>
          </div>
        </div>
      </section>

      <section className="about-statement">
        <div className="about-statement-inner">
          <span className="about-statement-mark">“</span>
          <p>
            We believe the future belongs to technology that is
            <span> useful, connected and built with purpose.</span>
          </p>
          <span className="about-statement-caption">
            THE THINKING BEHIND ARQLIQUE
          </span>
        </div>
      </section>

      <section className="about-ecosystem section-container" id="ecosystem">
        <div className="about-ecosystem-heading">
          <div>
            <div className="about-section-label">
              <span>02</span> / THE ARQLIQUE ECOSYSTEM
            </div>
            <h2>
              Meet the products.
              <br />
              <span>Discover what they make possible.</span>
            </h2>
          </div>

          <p>
            Thirteen user-facing products. Different capabilities.
            One wider digital ecosystem.
          </p>
        </div>

        <div className="about-products-grid">
          {products.map((product) => (
            <article
              className={`about-product-card tone-${product.tone}`}
              key={product.number}
            >
              <div className="about-product-card-top">
                <span className="about-product-number">{product.number}</span>
                <span className="about-product-symbol" aria-hidden="true">
                  ↗
                </span>
              </div>

              <div className="about-product-content">
                <span className="about-product-category">
                  {product.category}
                </span>

                <h3>{product.name}</h3>

                <p>{product.description}</p>
              </div>

              <div className="about-product-features">
                {product.features.map((feature) => (
                  <span key={feature}>
                    <span className="about-feature-dot" />
                    {feature}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="about-principles">
        <div className="section-container">
          <div className="about-section-label">
            <span>03</span> / OUR APPROACH
          </div>

          <div className="about-principles-heading">
            <h2>
              Built around
              <br />
              <span>meaningful technology.</span>
            </h2>
            <p>
              ARQLIQUE is shaped by a simple idea: digital products should
              have a clear purpose and create practical value.
            </p>
          </div>

          <div className="about-principles-grid">
            <article>
              <span className="about-principle-index">01</span>
              <h3>Purposeful by design</h3>
              <p>
                Every product is developed around a defined need,
                capability or digital experience.
              </p>
            </article>

            <article>
              <span className="about-principle-index">02</span>
              <h3>Connected experiences</h3>
              <p>
                Our ecosystem is designed so that distinct products
                can contribute to a wider digital environment.
              </p>
            </article>

            <article>
              <span className="about-principle-index">03</span>
              <h3>Room to grow</h3>
              <p>
                We are building an evolving collection of digital
                products for changing needs and new possibilities.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="about-closing">
        <div className="about-closing-glow" />
        <div className="about-closing-content">
          <img
            src="/Glossy%20Arqlique%20App%20Icon.jpg"
            alt=""
            className="about-closing-logo"
          />

          <span className="about-closing-eyebrow">
            YOUR NEXT DIGITAL EXPERIENCE STARTS HERE
          </span>

          <h2>
            Discover what&apos;s
            <br />
            <span>possible with ARQLIQUE.</span>
          </h2>

          <p>
            Explore the ecosystem and find the products that move
            your ideas, work and ambitions forward.
          </p>

          <div className="about-closing-actions">
            <a href="/download" className="about-primary-button">
              Explore the Download Page <span aria-hidden="true">↗</span>
            </a>
            <a href="/" className="about-dashboard-link">
              Go to ARQLIQUE Dashboard <span aria-hidden="true">→</span>
            </a>
            <a href="/updates" className="about-dashboard-link">
              Read Updates &amp; Blog <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </section>

      <footer className="about-footer">
        <a href="/" className="about-footer-brand">
          <img
            src="/Glossy%20Arqlique%20App%20Icon.jpg"
            alt=""
          />
          <span>ARQLIQUE</span>
        </a>

        <span className="about-footer-tagline">
          BUILT FOR WHAT&apos;S NEXT
        </span>

        <div className="about-footer-links">
          <a href="/download">Download</a>
          <a href="/">Dashboard</a>
          <a href="/updates">Updates &amp; Blog</a>
        </div>

        <span className="about-footer-copyright">
          © {new Date().getFullYear()} ARQLIQUE. All rights reserved.
        </span>
      </footer>
    </main>
  );
}
