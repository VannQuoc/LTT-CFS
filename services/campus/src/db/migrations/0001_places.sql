CREATE TABLE places (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  category_id uuid NOT NULL,
  FOREIGN KEY (school_id, category_id) REFERENCES map_categories (school_id, id),
  UNIQUE (school_id, id),
  name text NOT NULL,
  location geography(Point, 4326) NOT NULL,
  price_min integer NOT NULL CHECK (price_min >= 0),
  price_max integer NOT NULL CHECK (price_max >= price_min),
  hours text NOT NULL,
  media_ids uuid[] NOT NULL,
  media_target uuid,
  rating_sum bigint NOT NULL DEFAULT 0,
  review_count integer NOT NULL DEFAULT 0
);
CREATE INDEX places_school_category ON places (school_id, category_id, id);
CREATE INDEX places_location ON places USING gist (location);
CREATE INDEX places_bounds ON places USING gist ((location::geometry));
CREATE TABLE place_reviews (
  place_id uuid NOT NULL REFERENCES places (id),
  user_id uuid NOT NULL,
  rating integer NOT NULL,
  body text NOT NULL,
  PRIMARY KEY (place_id, user_id)
);
CREATE INDEX place_reviews_owner ON place_reviews (user_id);
CREATE TABLE place_contributions (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  user_id uuid,
  place_id uuid,
  draft jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  FOREIGN KEY (school_id, place_id) REFERENCES places (school_id, id)
);
CREATE INDEX place_contributions_school ON place_contributions (school_id, status, id);
CREATE INDEX place_contributions_owner ON place_contributions (user_id);
