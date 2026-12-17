import { DetailView, useDetail } from './WorkDetail';
import { WorkPanelHost } from './WorkPanel';
import type { PageTarget } from './WorkParts';

/** A job, issue or project detail page; its job and issue rows open panels. */
export default function WorkDetailPage(target: PageTarget) {
  const state = useDetail(target);
  return (
    <WorkPanelHost>
      <DetailView target={target} state={state} />
    </WorkPanelHost>
  );
}
