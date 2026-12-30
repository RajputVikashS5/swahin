import { useState } from 'react';
import { Link } from 'react-router-dom';
import '../styles/footer.css';

const SECTIONS = [
  {
    id: 'shop',
    title: 'SHOP',
    links: [
      { label: 'Home', to: '/' },
      { label: 'Shop all', to: '/products' },
      { label: 'Categories', to: '/categories' },
      { label: 'New Drops', to: '/products?sort=newest' },
      { label: 'Most Loved', to: '/products?sort=best' },
    ],
  },
  {
    id: 'help',
    title: 'HELP',
    links: [
      { label: 'Help centre', to: '/help' },
      { label: 'Complaints & support', to: '/complaints' },
      { label: 'Track orders', to: '/profile' },
      { label: 'Shipping policy', to: '/shipping-policy' },
      { label: 'Returns & refunds', to: '/return-refund' },
    ],
  },
  {
    id: 'quick',
    title: 'QUICK LINKS',
    links: [
      { label: 'About SWAH.IN', to: '/about-swah' },
      { label: 'Privacy policy', to: '/privacy-policy' },
      { label: 'Terms & conditions', to: '/terms' },
    ],
  },
];

export default function Footer() {
  const [openId, setOpenId] = useState(null);

  const toggle = (id) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <footer className="swah-footer">
      <div className="swah-footer-inner">
        <div className="swah-footer-top">
          <div className="swah-footer-brand">
            <h2 className="swah-footer-logo">SWAH.IN</h2>
            <p className="swah-footer-desc">
              Wear your identity. A considered edit of streetwear, gothic &amp; chrome pendants, accessories, and everyday essentials designed in India — crafted to keep your vibe real and somehow always having what you didn&apos;t know you needed.
            </p>
          </div>

          <div className="swah-footer-grid">
            {SECTIONS.map((sec) => {
              const isOpen = openId === sec.id;
              return (
                <div key={sec.id} className={`swah-footer-section${isOpen ? ' open' : ''}`}>
                  <button
                    type="button"
                    className="swah-footer-toggle"
                    aria-expanded={isOpen}
                    onClick={() => toggle(sec.id)}
                  >
                    <span>{sec.title}</span>
                    <span className="swah-footer-plus" aria-hidden="true">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  <nav className="swah-footer-links" aria-label={sec.title}>
                    {sec.links.map((item) =>
                      item.href ? (
                        <a
                          key={item.label}
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {item.label}
                        </a>
                      ) : (
                        <Link key={item.label} to={item.to}>
                          {item.label}
                        </Link>
                      )
                    )}
                  </nav>
                </div>
              );
            })}
          </div>

          <div className="swah-footer-contact">
            <h3 className="swah-footer-contact-title">CONTACT</h3>
            <div className="swah-footer-pills">
              <a className="swah-footer-pill" href="tel:+918218151644">
                <span className="swah-footer-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                </span>
                <span className="swah-footer-pill-text">
                  <strong>Call:</strong> +91 8218151644
                </span>
              </a>

              <a className="swah-footer-pill" href="mailto:support@swah.in">
                <span className="swah-footer-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                </span>
                <span className="swah-footer-pill-text">
                  <strong>Email:</strong> support@swah.in
                </span>
              </a>

              <a className="swah-footer-pill" href="https://www.instagram.com/swah.inn" target="_blank" rel="noopener noreferrer">
                <span className="swah-footer-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                  </svg>
                </span>
                <span className="swah-footer-pill-text">
                  <strong>Instagram:</strong> @swah.inn
                </span>
              </a>
            </div>
          </div>
        </div>

        <div className="swah-footer-bottom">
          <span>© {new Date().getFullYear()} SWAH.IN. All rights reserved.</span>
          <span>Secure online payments via Razorpay</span>
        </div>
      </div>
    </footer>
  );
}
