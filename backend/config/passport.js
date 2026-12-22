const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const User = require('../models/User');
const { enqueueOutboxEvent } = require('../utils/outboxEvent');

function parseAdminEmails() {
  return (process.env.ADMIN_GOOGLE_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function verifyGoogleUser(accessToken, refreshToken, profile, done) {
  try {
    const email = (profile.emails && profile.emails[0] && profile.emails[0].value || '').toLowerCase();
    const isAdmin = parseAdminEmails().includes(email);

    let user = await User.findOne({ googleId: profile.id });
    if (!user) {
      user = await User.create({
        googleId: profile.id,
        email,
        name: profile.displayName || '',
        avatar: (profile.photos && profile.photos[0] && profile.photos[0].value) || '',
        isAdmin,
      });

      // New account: queue the welcome email (never blocks sign-in)
      if (email) {
        await enqueueOutboxEvent('user.registered', `user.registered:${user.id}`, {
          userId: user.id,
          email,
          name: user.name || ''
        });
      }
    } else {
      // Preserve admin access for users assigned an RBAC role in the admin panel,
      // and always grant admin to emails listed in ADMIN_GOOGLE_EMAILS.
      user.isAdmin = Boolean(isAdmin || user.role);
      if (email && !user.email) user.email = email;
      await user.save();
    }

    done(null, user);
  } catch (err) {
    done(err);
  }
}

// Set up Google "Sign in with Google" strategies (Production + Development/Secondary) and session serialization.
function configPassport() {
  // Primary Google Strategy (Production / Default)
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && !process.env.GOOGLE_CLIENT_ID.includes('your_client_id')) {
    passport.use(
      'google',
      new GoogleStrategy(
        {
          clientID: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          callbackURL: process.env.GOOGLE_REDIRECT_URI,
        },
        verifyGoogleUser
      )
    );
  }

  // Secondary Google Strategy (Development / Testing)
  if (process.env.GOOGLE_CLIENT_ID_DEV && process.env.GOOGLE_CLIENT_SECRET_DEV && process.env.GOOGLE_REDIRECT_URI_DEV) {
    passport.use(
      'google-dev',
      new GoogleStrategy(
        {
          clientID: process.env.GOOGLE_CLIENT_ID_DEV,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET_DEV,
          callbackURL: process.env.GOOGLE_REDIRECT_URI_DEV,
        },
        verifyGoogleUser
      )
    );
  }

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id, done) => {
    try {
      const user = await User.findById(id);
      done(null, user);
    } catch (err) {
      done(err);
    }
  });
}

module.exports = configPassport;
module.exports.parseAdminEmails = parseAdminEmails;