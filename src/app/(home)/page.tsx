import ProjectStatus from '@/components/project-status';
import { createMetadata } from '@/lib/metadata';

export const metadata = createMetadata({
  title: { absolute: 'Bluelink: paused indefinitely' },
  description: 'Bluelink is no longer in active development. What was built, what was not finished, and what it means if you use it.',
});

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <ProjectStatus />
    </div>
  );
}
