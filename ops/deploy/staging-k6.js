import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 2,
  duration: '10s',
  thresholds: { checks: ['rate==1'], http_req_failed: ['rate==0'] },
};

export default function () {
  const results = http.batch([
    'http://sample:3000/health/ready',
    'http://settings:3000/health/ready',
  ]);
  for (const result of results) {
    check(result, { 'ready': (response) => response.status === 200 });
  }
  sleep(0.2);
}
