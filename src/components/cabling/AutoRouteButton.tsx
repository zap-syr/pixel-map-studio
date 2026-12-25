import { useState } from 'react';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';

interface AutoRouteButtonProps {
  screenName: string;
  /** The plan was made by hand: it is asked before it is replaced. */
  edited: boolean;
  disabled?: boolean;
  onRoute: () => void;
}

export default function AutoRouteButton({ screenName, edited, disabled, onRoute }: AutoRouteButtonProps) {
  const [asking, setAsking] = useState(false);
  const route = () => {
    setAsking(false);
    onRoute();
  };
  return (
    <>
      <Button size="sm" disabled={disabled} onClick={() => (edited ? setAsking(true) : onRoute())}>
        Auto route
      </Button>
      {asking && (
        <Dialog
          title={`Route ${screenName} again?`}
          description="The chains drawn by hand are replaced by automatic ones. Undo brings them back."
          onCancel={() => setAsking(false)}
          onEnter={route}
        >
          <div className="flex justify-end gap-2">
            <Button onClick={() => setAsking(false)}>Cancel</Button>
            <Button variant="primary" onClick={route}>
              Route again
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
