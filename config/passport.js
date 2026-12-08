const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const User = require('../models/User');

function parseAdminEmails() {
  return (process.env.ADMIN_GOOGLE_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

// Set up the Google "Sign in with Google" strategy and session serialization.
function configPassport() {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        // Must exactly match an Authorized redirect URI you registered in Google Cloud Console.
        callbackURL: process.env.GOOGLE_REDIRECT_URI,
      },
      async (accessToken, refreshToken, profile, done) => {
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
          } else {
            // Re-check admin status so changes to the allowlist apply on next login.
            user.isAdmin = isAdmin;
            if (email && !user.email) user.email = email;
            await user.save();
          }

          done(null, user);
        } catch (err) {
          done(err);
        }
      }
    )
  );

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
