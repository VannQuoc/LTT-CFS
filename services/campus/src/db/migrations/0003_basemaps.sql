-- Nền bản đồ do trường tự tạo trong trang quản trị (D-069). File nằm ở bucket
-- công khai của Media; bảng chỉ giữ trạng thái bản dựng và URL đã tải lên.
CREATE TABLE basemap_builds (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  UNIQUE (school_id, id),
  bounds jsonb NOT NULL,
  max_zoom integer NOT NULL CHECK (max_zoom BETWEEN 0 AND 22),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'ready', 'failed')),
  failure text,
  tile_count integer,
  bytes bigint,
  source text,
  tiles_url text,
  assets_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  lease uuid,
  finished_at timestamptz,
  CHECK ((status = 'ready') = (tiles_url IS NOT NULL AND assets_url IS NOT NULL))
);
CREATE INDEX basemap_builds_school ON basemap_builds (school_id, created_at DESC);
CREATE INDEX basemap_builds_pending ON basemap_builds (status, created_at)
  WHERE status IN ('queued', 'running');
CREATE TABLE school_basemaps (
  school_id uuid PRIMARY KEY,
  build_id uuid NOT NULL,
  FOREIGN KEY (school_id, build_id) REFERENCES basemap_builds (school_id, id)
);
