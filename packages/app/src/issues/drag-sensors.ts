"use client";

import {
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  type KeyboardSensorOptions,
  type MouseSensorOptions,
  type SensorDescriptor,
  type SensorOptions,
  type TouchSensorOptions,
} from "@dnd-kit/core";
import { useLayoutEffect, useRef, useState } from "react";
import { useCanEdit } from "./editing";

type Allowed = { canDrag: () => boolean };

type StartsOn = {
  eventName: string;
  handler: (event: never, options: never, context: never) => boolean | undefined;
};

/** What starts a drag, only while issues may be changed. */
const ifAllowed = <On extends StartsOn>(activators: On[]) =>
  activators.map(({ eventName, handler }) => ({
    eventName,
    handler: (event: never, options: never, context: never) =>
      (options as Allowed).canDrag() && handler(event, options, context),
  })) as On[];

class Mouse extends MouseSensor {
  static override activators = ifAllowed(MouseSensor.activators);
}
class Touch extends TouchSensor {
  static override activators = ifAllowed(TouchSensor.activators);
}
class Keyboard extends KeyboardSensor {
  static override activators = ifAllowed(KeyboardSensor.activators);
}

/**
 * What starts a drag. The sensors stay the same for as long as the list or board is there: dnd-kit prepares touch
 * for the ones it begins with only, and new ones would draw every row again. So while issues can't be changed
 * (issues/editing.tsx) they're there, and don't start.
 */
export function useDragSensors(options: {
  mouse: MouseSensorOptions;
  touch?: TouchSensorOptions;
  keyboard: KeyboardSensorOptions;
}): SensorDescriptor<SensorOptions>[] {
  const canEdit = useCanEdit();
  const allowed = useRef(canEdit);
  useLayoutEffect(() => {
    allowed.current = canEdit;
  });
  const [sensors] = useState(() => {
    const canDrag = () => allowed.current;
    const { mouse, touch, keyboard } = options;
    return [
      { sensor: Mouse, options: { ...mouse, canDrag } },
      ...(touch ? [{ sensor: Touch, options: { ...touch, canDrag } }] : []),
      { sensor: Keyboard, options: { ...keyboard, canDrag } },
    ];
  });
  return sensors;
}
