import { Link } from 'react-router-dom';
import { toast } from '../utils/index';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <div className="brand" style={{ textAlign: 'left' }}>SWAH.IN</div>
            <p className="muted" style={{ maxWidth: '290px' }}>
              Wear your identity. A considered edit of streetwear and everyday essentials.
            </p>
            <p className="eyebrow">Stay in the loop</p>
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
            <Link to="/categories">Categories</Link>
            <Link to="/products">Shop all</Link>
            <Link to="/wishlist">Wishlist</Link>
          </div>
          <div>
            <h4>Help</h4>
            <a href="tel:+918218151644">Call us: +91 8218151644 (India)</a>
            <Link to="/shipping-policy">Shipping policy</Link>
            <Link to="/return-refund">Returns &amp; refunds</Link>
          </div>
          <div>
            <h4>Information</h4>
            <Link to="/about-swah">About SWAH.IN</Link>
            <Link to="/privacy-policy">Privacy policy</Link>
            <Link to="/terms">Terms &amp; conditions</Link>
            <a href="https://www.instagram.com/swah.inn" target="_blank" rel="noopener noreferrer">Instagram ↗</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} SWAH.IN. All rights reserved.</span>
          <span>Made for those who move differently.</span>
        </div>
      </div>
    </footer>
  );
}
