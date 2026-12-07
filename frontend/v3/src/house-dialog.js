// HouseDialog (GUL-2954): a house on the town map stays closed at every zoom, so the inside of
// a house is shown here instead. A click on a house opens this dialog: a second camera looks at
// the room the town draws off the map (ROOM_OFFSET), a mirror of the resident stands in it while
// the agent is inside, and the RoomCard next to it shows the agent's activity and latest events.
// Escape, the close button and a click outside close it; the town camera never moves.
import { ROOM_OFFSET, dialogZoom, insideHouse } from './interiors.js';
import { project, unproject } from './iso.js';
import { RoomCard } from './card.js';

export class HouseDialog {
  constructor(scene, building) {
    this.scene = scene;
    this.building = building;
    this.office = null;
    this.root = document.getElementById('house-dialog');
    this.roomBox = this.root ? this.root.querySelector('.house-room') : null;
    this.backdrop = this.root ? this.root.querySelector('.house-backdrop') : null;
    this.card = new RoomCard(() => this.close(), 'house-card');
    this.cam = scene.cameras.add(0, 0, 1, 1)
      .setVisible(false)
      .setRoundPixels(true)
      .setBackgroundColor('#1b1410');
    this.mirror = scene.add.image(0, 0).setOrigin(0.5, 1).setVisible(false);
    scene.events.on('update', () => this.update());
    if (this.backdrop) this.backdrop.addEventListener('click', () => this.close());
  }

  get isOpen() {
    return Boolean(this.office);
  }

  open(office) {
    if (!office || !office.plot) return;
    if (this.isOpen) this.close();
    this.office = office;
    this.building.openIndex = office.plot.index;
    this.building.updateRoofs();
    if (this.root) this.root.hidden = false;
    this.card.show(office);
    this.cam.setVisible(true);
    this.update();
  }

  close() {
    if (!this.isOpen) return;
    if (this.root) this.root.hidden = true;
    this.card.hide();
    this.cam.setVisible(false);
    this.mirror.setVisible(false);
    this.office = null;
    this.building.openIndex = null;
    this.building.updateRoofs();
  }

  /** The floor image of the open room, or null while the town has not drawn it yet. */
  roomFloor() {
    const office = this.office;
    const images = office && this.building.rooms && this.building.rooms.get(office.plot.index);
    return images && images.length ? images[0] : null;
  }

  update() {
    const office = this.office;
    if (!office) return;
    const floor = this.roomFloor();
    if (floor && this.roomBox) {
      const box = this.roomBox.getBoundingClientRect();
      const canvas = this.scene.game.canvas.getBoundingClientRect();
      const x = Math.round(box.left - canvas.left);
      const y = Math.round(box.top - canvas.top);
      const w = Math.round(box.width);
      const h = Math.round(box.height);
      if (w > 0 && h > 0) {
        this.cam.setViewport(x, y, w, h);
        this.cam.setZoom(dialogZoom({ w, h }, { w: floor.width, h: floor.height }));
        this.cam.centerOn(floor.x + floor.width / 2, floor.y + floor.height / 2);
      }
    }
    this.syncMirror(office);
  }

  /**
   * The resident, mirrored into the off-map room. Only while its character stands inside the
   * house footprint do we draw it; the pose, flip and sitting crop come from the town sprite.
   */
  syncMirror(office) {
    const src = office.character && office.character.sprite;
    if (!src) {
      this.mirror.setVisible(false);
      return;
    }
    const t = unproject(src.x, src.y);
    if (!insideHouse(office.plot, Math.floor(t.tx), Math.floor(t.ty))) {
      this.mirror.setVisible(false);
      return;
    }
    const off = project(ROOM_OFFSET, ROOM_OFFSET);
    this.mirror
      .setTexture(src.texture.key, src.frame.name)
      .setFlipX(src.flipX)
      .setPosition(src.x + off.x, src.y + off.y)
      .setDepth(src.depth + off.y)
      .setVisible(true);
    if (src.isCropped) this.mirror.setCrop(src._crop.x, src._crop.y, src._crop.width, src._crop.height);
    else this.mirror.setCrop();
  }
}
