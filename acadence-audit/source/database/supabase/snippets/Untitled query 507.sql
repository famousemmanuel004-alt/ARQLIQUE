




-- Define the relationships between tables
CREATE TABLE user_roles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  role_id INTEGER NOT NULL REFERENCES roles(id)
);

-- Add columns to store user's password hash
ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NOT NULL;

-- Add fields to store user's data (name, email, etc.)
INSERT INTO users (name, email, password) VALUES ('John Doe', 'john@example.com', '$hashed_password_value');