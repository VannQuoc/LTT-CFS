import type { Preview } from '@storybook/nextjs-vite';
import '../app/globals.css';

// Mọi story xem được ở sáng/tối và 390/1280 px (Plan 2 §2).
const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Chế độ màu',
      toolbar: { icon: 'mirror', items: ['light', 'dark'], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'light' },
  parameters: {
    viewport: {
      options: {
        mobile: { name: '390 px', styles: { width: '390px', height: '844px' } },
        desktop: {
          name: '1280 px',
          styles: { width: '1280px', height: '800px' },
        },
      },
    },
  },
  decorators: [
    (Story, context) => {
      document.documentElement.dataset.theme = String(
        context.globals.theme ?? 'light',
      );
      return (
        <div
          style={{
            padding: 16,
            background: 'var(--color-bg)',
            color: 'var(--color-fg)',
          }}
        >
          <Story />
        </div>
      );
    },
  ],
};

export default preview;
