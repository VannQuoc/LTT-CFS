'use client';

import {
  ArrowsClockwiseIcon,
  EyeIcon,
  MapTrifoldIcon,
  PowerIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { campusClient } from '@/features/auth';
import type {
  BasemapBuild,
  SchoolMap,
  Viewport,
} from '@/shared/api/campus-client';
import { P1Error } from '@/shared/api/p1-client';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { BoundsFields } from './bounds-fields';
import { basemapReady, CampusMap } from './map';
import { boundsAround, estimateTiles } from './map/tiles';
import { placesKey } from './place-list';

const buildsKey = (schoolId: string) =>
  [...placesKey(schoolId), 'basemaps'] as const;

const zooms = [15, 14, 13, 12] as const;
const zoomHints: Record<(typeof zooms)[number], string> = {
  15: 'thấy rõ từng con hẻm, nên dùng',
  14: 'thấy đường lớn và tên phố',
  13: 'nhẹ hơn, ít chi tiết',
  12: 'chỉ để xem cả khu vực rộng',
};

const failures: Record<string, string> = {
  source_unavailable:
    'Không tải được dữ liệu OpenStreetMap. Kiểm tra nguồn trong Cài đặt rồi tạo lại.',
  source_unsupported: 'Nguồn bản đồ không phải dạng vector tiles hỗ trợ.',
  too_many_tiles: 'Vùng quá lớn so với giới hạn. Thu nhỏ vùng hoặc giảm zoom.',
  empty_area: 'Nguồn không có dữ liệu ở vùng này.',
  assets_unavailable:
    'Không tải được font hoặc biểu tượng bản đồ. Kiểm tra địa chỉ tài nguyên trong Cài đặt.',
  upload_failed:
    'Không tải được file lên bucket. Kiểm tra cấu hình lưu trữ của Media.',
  timeout: 'Tạo quá lâu nên đã dừng. Thử lại với vùng nhỏ hơn.',
};

const statusText: Record<BasemapBuild['status'], string> = {
  queued: 'Đang chờ',
  running: 'Đang tạo',
  ready: 'Sẵn sàng',
  failed: 'Lỗi',
};

function badgeTone(build: BasemapBuild) {
  if (build.active) return 'badge-accent';
  if (build.status === 'ready') return 'badge-success';
  if (build.status === 'failed') return 'badge-danger';
  return 'badge-warning';
}

function size(bytes: number) {
  return bytes >= 1_000_000
    ? (bytes / 1_000_000).toLocaleString('vi-VN', {
        maximumFractionDigits: 1,
      }) + ' MB'
    : Math.max(1, Math.round(bytes / 1000)).toLocaleString('vi-VN') + ' KB';
}

function when(iso: string) {
  return new Date(iso).toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

/**
 * Nền bản đồ tự host: admin khoanh vùng, Campus tự cắt dữ liệu OpenStreetMap,
 * lấy font và biểu tượng rồi tải lên bucket. Bản sẵn sàng bật được ngay; trình
 * duyệt của học sinh chỉ gọi tới bucket của trường.
 */
export function BasemapAdmin({
  schoolId,
  map,
}: {
  schoolId: string;
  map: SchoolMap;
}) {
  const client = useQueryClient();
  const builds = useQuery({
    queryKey: buildsKey(schoolId),
    queryFn: ({ signal }) => campusClient.basemapBuilds(schoolId, signal),
    refetchInterval: (query) =>
      query.state.data?.some(
        ({ status }) => status === 'queued' || status === 'running',
      )
        ? 4000
        : false,
  });
  const [preview, setPreview] = useState<string | null>(null);
  const refresh = () =>
    client.invalidateQueries({ queryKey: placesKey(schoolId) });
  const activate = useMutation({
    mutationFn: (buildId: string | null) =>
      campusClient.activateBasemap(schoolId, buildId),
    onSuccess: async (_result, buildId) => {
      toast.success(
        buildId
          ? 'Đã bật nền bản đồ mới cho cả trường.'
          : 'Đã tắt nền bản đồ. Trang quán quay về dạng danh sách.',
      );
      await refresh();
    },
    onError: () => toast.error('Chưa đổi được nền bản đồ. Thử lại nhé.'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => campusClient.deleteBasemapBuild(schoolId, id),
    onSuccess: async () => {
      toast.success('Đã xoá bản nền bản đồ và file trên bucket.');
      await refresh();
    },
    onError: (error) =>
      toast.error(
        error instanceof P1Error && error.status === 409
          ? 'Không xoá được bản đang bật hoặc đang tạo.'
          : 'Chưa xoá được. Thử lại nhé.',
      ),
  });
  const shown = builds.data?.find(({ id }) => id === preview);
  const busy = builds.data?.some(
    ({ status }) => status === 'queued' || status === 'running',
  );

  return (
    <section aria-labelledby="basemap-title" className="admin-section">
      <h2 id="basemap-title" className="admin-section-title">
        Nền bản đồ
      </h2>
      <p className="setting-description">
        Chọn vùng quanh trường, máy chủ tự lấy dữ liệu OpenStreetMap, font và
        biểu tượng rồi lưu vào bucket của trường. Xong thì bấm Bật là học sinh
        thấy bản đồ ở trang quán. Lần đầu dùng, bucket công khai cần bật CORS và
        quy tắc cache một lần theo hướng dẫn ops/runbooks/basemap.md.
      </p>
      <BuildForm schoolId={schoolId} map={map} disabled={!!busy} />
      {builds.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : builds.isError ? (
        <ErrorState
          title="Chưa tải được danh sách nền bản đồ"
          description="Kiểm tra mạng hoặc quyền quản lý dữ liệu Campus."
          action={
            <Button variant="secondary" onClick={() => void builds.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : builds.data.length === 0 ? (
        <EmptyState
          icon={<MapTrifoldIcon size={28} aria-hidden="true" />}
          title="Chưa có bản nền nào"
          description="Tạo bản đầu tiên ở trên; thường mất dưới một phút."
        />
      ) : (
        <ul className="admin-list" aria-label="Các bản nền bản đồ">
          {builds.data.map((build) => (
            <li key={build.id} className="admin-row">
              <div className="admin-row-text">
                <p className="admin-user-name">
                  {when(build.createdAt)} · zoom tối đa {build.maxZoom}
                </p>
                <p className="admin-row-meta">
                  <span className={'badge ' + badgeTone(build)}>
                    {build.active ? 'Đang dùng' : statusText[build.status]}
                  </span>
                  {build.tileCount !== null && (
                    <span>
                      {build.tileCount.toLocaleString('vi-VN')} ô bản đồ
                    </span>
                  )}
                  {build.bytes !== null && <span>{size(build.bytes)}</span>}
                </p>
                {build.status === 'failed' && (
                  <p className="page-hint" role="note">
                    {failures[build.failure ?? ''] ??
                      'Tạo không thành công. Thử tạo lại.'}
                  </p>
                )}
              </div>
              <div className="detail-actions">
                {build.status === 'ready' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<EyeIcon size={16} aria-hidden="true" />}
                    aria-pressed={preview === build.id}
                    onClick={() =>
                      setPreview(preview === build.id ? null : build.id)
                    }
                  >
                    Xem trước
                  </Button>
                )}
                {build.status === 'ready' && (
                  <Button
                    size="sm"
                    variant={build.active ? 'secondary' : 'primary'}
                    icon={<PowerIcon size={16} aria-hidden="true" />}
                    pending={
                      activate.isPending &&
                      activate.variables === (build.active ? null : build.id)
                    }
                    onClick={() =>
                      activate.mutate(build.active ? null : build.id)
                    }
                  >
                    {build.active ? 'Tắt' : 'Bật'}
                  </Button>
                )}
                {!build.active && build.status !== 'running' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<TrashIcon size={16} aria-hidden="true" />}
                    pending={remove.isPending && remove.variables === build.id}
                    onClick={() => remove.mutate(build.id)}
                  >
                    Xoá
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {shown?.tilesUrl && shown.assetsUrl && (
        <CampusMap
          key={shown.id}
          basemap={{
            ...(map.basemap ?? { maxZoom: 19, focusZoom: 17 }),
            tilesUrl: shown.tilesUrl,
            assetsUrl: shown.assetsUrl,
          }}
          viewport={map.viewport ?? shown.bounds}
          label="Xem trước nền bản đồ"
        />
      )}
    </section>
  );
}

type Mode = 'map' | 'radius' | 'edges';

function BuildForm({
  schoolId,
  map,
  disabled,
}: {
  schoolId: string;
  map: SchoolMap;
  disabled: boolean;
}) {
  const client = useQueryClient();
  const ready = basemapReady(map.basemap);
  const [mode, setMode] = useState<Mode>(ready ? 'map' : 'radius');
  const [fromMap, setFromMap] = useState<Viewport | null>(map.viewport);
  const [edges, setEdges] = useState<Viewport | null>(map.viewport);
  const center = map.viewport && {
    lat: (map.viewport.south + map.viewport.north) / 2,
    lng: (map.viewport.west + map.viewport.east) / 2,
  };
  const [radius, setRadius] = useState({
    lat: center ? center.lat.toFixed(6) : '',
    lng: center ? center.lng.toFixed(6) : '',
    km: '3',
  });
  const [maxZoom, setMaxZoom] = useState<(typeof zooms)[number]>(15);
  const lat = Number(radius.lat);
  const lng = Number(radius.lng);
  const km = Number(radius.km);
  const fromRadius =
    radius.lat.trim() &&
    radius.lng.trim() &&
    Math.abs(lat) <= 85 &&
    Math.abs(lng) <= 180 &&
    km > 0 &&
    km <= 50
      ? boundsAround(lat, lng, km)
      : null;
  const bounds =
    mode === 'map' ? fromMap : mode === 'edges' ? edges : fromRadius;
  const tiles = bounds ? estimateTiles(bounds, maxZoom) : 0;
  const create = useMutation({
    mutationFn: (input: { bounds: Viewport; maxZoom: number }) =>
      campusClient.createBasemapBuild(schoolId, input),
    onSuccess: async () => {
      toast.success('Đã gửi yêu cầu. Trạng thái tự cập nhật bên dưới.');
      await client.invalidateQueries({ queryKey: buildsKey(schoolId) });
    },
    onError: (error) =>
      toast.error(
        error instanceof P1Error && error.status === 409
          ? 'Đang có một bản đang tạo. Chờ bản đó xong rồi thử lại.'
          : error instanceof P1Error && error.status === 400
            ? 'Vùng quá lớn hoặc zoom vượt giới hạn trong Cài đặt.'
            : 'Chưa gửi được yêu cầu. Thử lại nhé.',
      ),
  });
  const modes: [Mode, string][] = [
    ...(ready ? [['map', 'Khung bản đồ'] as [Mode, string]] : []),
    ['radius', 'Quanh điểm'],
    ['edges', 'Bốn cạnh'],
  ];

  return (
    <div className="basemap-form">
      <div className="segmented" role="radiogroup" aria-label="Cách chọn vùng">
        {modes.map(([option, label]) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={mode === option}
            onClick={() => setMode(option)}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'map' && ready && (
        <>
          <p className="page-hint">
            Kéo và zoom tới vùng cần có bản đồ; phần đang thấy là vùng sẽ tạo.
            Muốn mở rộng ra ngoài nền hiện tại, dùng “Quanh điểm”.
          </p>
          <CampusMap
            basemap={map.basemap!}
            viewport={map.viewport}
            label="Bản đồ để khoanh vùng tạo nền mới"
            onViewChange={setFromMap}
          />
        </>
      )}
      {mode === 'radius' && (
        <div className="field-pair">
          {(
            [
              ['lat', 'Vĩ độ tâm (ví dụ 10.0341)'],
              ['lng', 'Kinh độ tâm (ví dụ 105.7835)'],
              ['km', 'Bán kính (km)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="field">
              <span className="field-label">{label}</span>
              <input
                className="field-input"
                inputMode="decimal"
                value={radius[key]}
                onChange={(event) =>
                  setRadius({ ...radius, [key]: event.target.value })
                }
              />
            </label>
          ))}
        </div>
      )}
      {mode === 'edges' && <BoundsFields value={edges} onChange={setEdges} />}
      <label className="field">
        <span className="field-label">Mức chi tiết</span>
        <select
          className="field-input"
          value={maxZoom}
          onChange={(event) =>
            setMaxZoom(Number(event.target.value) as (typeof zooms)[number])
          }
        >
          {zooms.map((zoom) => (
            <option key={zoom} value={zoom}>
              Zoom {zoom}: {zoomHints[zoom]}
            </option>
          ))}
        </select>
      </label>
      <p className="page-hint" aria-live="polite">
        {bounds
          ? `Khoảng ${tiles.toLocaleString('vi-VN')} ô bản đồ. Vùng quanh một trường (bán kính 2 đến 5 km) thường chỉ vài nghìn ô.`
          : 'Nhập đủ vùng để xem ước lượng.'}
      </p>
      <Button
        icon={<ArrowsClockwiseIcon size={16} aria-hidden="true" />}
        disabled={!bounds || disabled}
        pending={create.isPending}
        onClick={() => bounds && create.mutate({ bounds, maxZoom })}
      >
        {disabled ? 'Đang tạo một bản…' : 'Tạo nền bản đồ'}
      </Button>
    </div>
  );
}
