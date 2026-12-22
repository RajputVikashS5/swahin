import { Link } from 'react-router-dom';
import { toast } from '../utils/index';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <div className="brand" style={{ textAlign: 'left', fontWeight: 800, letterSpacing: '0.12em', fontSize: '1.2rem' }}>SWAH.IN</div>
            <p className="muted" style={{ maxWidth: '300px', marginTop: '8px', lineHeight: 1.6 }}>
              Wear your identity. A considered edit of streetwear, gothic &amp; chrome pendants, accessories, and everyday essentials designed in India.
            </p>
            <p className="eyebrow" style={{ marginTop: '16px' }}>Stay in the loop</p>
            <form
              className="search-box"
              onSubmit={(e) => {
                e.preventDefault();
                toast('Thanks for subscribing!');
                e.target.reset();
              }}
            >
              <input type="email" required placeholder="Your email address" aria-label="Email address" />
              <button className="btn small" type="submit">Join</button>
            </form>
          </div>
          <div>
            <h4>Explore</h4>
            <Link to="/">Home</Link>
            <Link to="/products">Shop all</Link>
            <Link to="/categories">Categories</Link>
            <Link to="/about-swah">About SWAH.IN</Link>
          </div>
          <div>
            <h4>Customer Care</h4>
            <Link to="/help">Help centre</Link>
            <Link to="/complaints">Complaints &amp; support</Link>
            <Link to="/profile">Track orders</Link>
            <a href="tel:+918218151644">Call: +91 8218151644</a>
            <a href="mailto:support@swah.in">support@swah.in</a>
          </div>
          <div>
            <h4>Policies &amp; Legal</h4>
            <Link to="/shipping-policy">Shipping policy</Link>
            <Link to="/return-refund">Returns &amp; refunds</Link>
            <Link to="/privacy-policy">Privacy policy</Link>
            <Link to="/terms">Terms &amp; conditions</Link>
            <a href="https://www.instagram.com/swah.inn" target="_blank" rel="noopener noreferrer">Instagram @swah.inn ↗</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} SWAH.IN. All rights reserved.</span>
          <span>Secure payments via Razorpay &amp; Cash on Delivery · Made for those who move differently.</span>
        </div>
      </div>
    </footer>
  );
}
