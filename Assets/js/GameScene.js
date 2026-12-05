class GameScene extends Phaser.Scene {
  constructor() {
    super({ key: 'GameScene' });
  }

  // Játék állapot kezelés
  init(data) {
    const saved = GameStorage.load();
    this.level = data && data.level !== undefined ? data.level : saved.level;
    this.score = data && data.score !== undefined ? data.score : saved.score;
    this.lives = data && data.lives !== undefined ? data.lives : 3;
    this.collectedTotal =
      data && data.collectedTotal !== undefined ? data.collectedTotal : saved.collectedTotal;

    this.isTransitioning = false;
    this.isInvulnerable = false;
    this.portalUnlocked = false;
    this.swipeDirection = { x: 0, y: 0 };
  }

  // Fájlok előtöltése
  preload() {
    this.load.image('player_ext', 'assets/img/player.png');
    this.load.audio('pickup_ext', 'assets/pickup.wav');
    this.load.audio('hit_ext', 'assets/hit.wav');
    this.load.audio('portal_ext', 'assets/portal.wav');
  }

  create() {
    // Textúrák
    this.createProceduralTextures();

    // Grid
    this.drawBackgroundGrid();

    // Pályaadatok betöltése (ha túllépte a 3. pályát, ciklikusan nehezedik tovább)
    const levelIndex = (this.level - 1) % LEVELS.length;
    const cycleMultiplier = 1 + Math.floor((this.level - 1) / LEVELS.length) * 0.25;
    this.currentLevelData = LEVELS[levelIndex];

    // Fizikai elemek
    this.walls = this.physics.add.staticGroup();
    this.gems = this.physics.add.group();
    this.enemies = this.physics.add.group();

    let spawnX = 60;
    let spawnY = 60;
    let portalX = 400;
    let portalY = 300;

    // 2D grid
    const grid = this.currentLevelData.grid;
    for (let row = 0; row < grid.length; row++) {
      for (let col = 0; col < grid[row].length; col++) {
        const cell = grid[row][col];
        const x = col * TILE_SIZE + TILE_SIZE / 2;
        const y = row * TILE_SIZE + TILE_SIZE / 2;

        if (cell === 1) {
          const wall = this.walls.create(x, y, 'wall_tex');
          wall.refreshBody();
        } else if (cell === 2) {
          const gem = this.gems.create(x, y, 'gem_tex');
          // Animáció
          this.tweens.add({
            targets: gem,
            scale: { from: 0.85, to: 1.15 },
            duration: 650,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
          });
        } else if (cell === 3) {
          spawnX = x;
          spawnY = y;
        } else if (cell === 4) {
          portalX = x;
          portalY = y;
        }
      }
    }

    // Kijárati portál létrehozása 
    this.portal = this.physics.add.sprite(portalX, portalY, 'portal_tex');
    this.portal.setAlpha(0.25);
    this.portal.setScale(0.8);

    // Játékos létrehozása
    const playerKey =
      this.textures.exists('player_ext') &&
      this.textures.get('player_ext').key !== '__MISSING'
        ? 'player_ext'
        : 'player_tex';

    this.player = this.physics.add.sprite(spawnX, spawnY, playerKey);
    this.player.setDisplaySize(38, 38);
    this.player.body.setSize(30, 30);
    this.player.setDrag(900);
    this.player.setMaxVelocity(250);

    // Mozgó ellenségek
    this.spawnEnemies(
      this.currentLevelData.enemyCount,
      this.currentLevelData.enemySpeed * cycleMultiplier,
      spawnX,
      spawnY
    );

    // Részecske
    this.particles = this.add.particles(0, 0, 'spark_tex', {
      speed: { min: 60, max: 220 },
      scale: { start: 1, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 450,
      blendMode: 'ADD',
      emitting: false
    });
    this.particles.setDepth(50);

    // Ütközés, átfedés
    this.physics.add.collider(this.player, this.walls);
    this.physics.add.collider(this.enemies, this.walls);
    this.physics.add.overlap(this.player, this.gems, this.collectGem, null, this);
    this.physics.add.overlap(this.player, this.enemies, this.hitEnemy, null, this);
    this.physics.add.overlap(this.player, this.portal, this.enterPortal, null, this);

    //Kettős beviteli mód
    this.setupControls();

    //Dinamikus UI, HUD
    this.createHUD();

    // Kezdeti felirat
    this.showBanner(`SZINT ${this.level}: ${this.currentLevelData.name}`);
  }

  update() {
    if (this.isTransitioning) return;

    this.handlePlayerMovement();

    // screen wrapping
    this.wrapEntity(this.player);
    this.enemies.children.iterate((enemy) => {
      if (enemy) {
        this.wrapEntity(enemy);
        enemy.angle += 2.5;
      }
    });

    if (this.portalUnlocked) {
      this.portal.angle += 2;
    }
  }

  // Textúrák generálása
  createProceduralTextures() {
    if (!this.textures.exists('wall_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x111927, 1);
      g.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
      g.lineStyle(2, 0x00f0ff, 0.9);
      g.strokeRect(1, 1, TILE_SIZE - 2, TILE_SIZE - 2);
      g.generateTexture('wall_tex', TILE_SIZE, TILE_SIZE);
      g.destroy();
    }

    if (!this.textures.exists('player_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x00ff9d, 1);
      g.fillCircle(16, 16, 13);
      g.lineStyle(2, 0xffffff, 1);
      g.strokeCircle(16, 16, 13);
      g.generateTexture('player_tex', 32, 32);
      g.destroy();
    }

    if (!this.textures.exists('gem_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xffd600, 1);
      g.fillTriangle(12, 2, 22, 12, 12, 22);
      g.fillTriangle(12, 2, 2, 12, 12, 22);
      g.generateTexture('gem_tex', 24, 24);
      g.destroy();
    }

    if (!this.textures.exists('enemy_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xff1744, 1);
      g.fillRect(4, 4, 20, 20);
      g.lineStyle(2, 0xff8a80, 1);
      g.strokeRect(4, 4, 20, 20);
      g.generateTexture('enemy_tex', 28, 28);
      g.destroy();
    }

    if (!this.textures.exists('portal_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.lineStyle(4, 0xd500f9, 1);
      g.strokeCircle(18, 18, 14);
      g.lineStyle(2, 0x00e5ff, 1);
      g.strokeCircle(18, 18, 8);
      g.generateTexture('portal_tex', 36, 36);
      g.destroy();
    }

    if (!this.textures.exists('spark_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xffffff, 1);
      g.fillCircle(4, 4, 4);
      g.generateTexture('spark_tex', 8, 8);
      g.destroy();
    }
  }

  drawBackgroundGrid() {
    const bg = this.add.graphics();
    bg.lineStyle(1, 0x162235, 0.6);
    for (let x = 0; x <= 800; x += TILE_SIZE) {
      bg.moveTo(x, 0);
      bg.lineTo(x, 600);
    }
    for (let y = 0; y <= 600; y += TILE_SIZE) {
      bg.moveTo(0, y);
      bg.lineTo(800, y);
    }
    bg.strokePath();
    bg.setDepth(0);
  }

  spawnEnemies(count, speed, safeX, safeY) {
    for (let i = 0; i < count; i++) {
      let ex, ey;
      do {
        ex = Phaser.Math.Between(80, 720);
        ey = Phaser.Math.Between(80, 520);
      } while (Phaser.Math.Distance.Between(ex, ey, safeX, safeY) < 150);

      const enemy = this.enemies.create(ex, ey, 'enemy_tex');
      enemy.setBounce(1, 1);
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      enemy.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    }
  }

  // Beviteli módok
  setupControls() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      reset: Phaser.Input.Keyboard.KeyCodes.R
    });

    // Új játék (R) billentyű
    this.wasd.reset.on('down', () => {
      const fresh = GameStorage.resetProgress();
      this.scene.restart({ level: 1, score: 0, lives: 3, collectedTotal: fresh.collectedTotal });
    });

    // Érintés / Egér vezérlés 
    this.pointerStart = null;
    this.isPointerDown = false;

    this.input.on('pointerdown', (pointer) => {
      this.isPointerDown = true;
      this.pointerStart = { x: pointer.x, y: pointer.y };
    });

    this.input.on('pointermove', (pointer) => {
      if (!this.isPointerDown || !this.pointerStart) return;
      const dx = pointer.x - this.pointerStart.x;
      const dy = pointer.y - this.pointerStart.y;
      if (Math.hypot(dx, dy) > 12) {
        const len = Math.hypot(dx, dy);
        this.swipeDirection = { x: dx / len, y: dy / len };
      }
    });

    this.input.on('pointerup', (pointer) => {
      if (this.pointerStart) {
        const dx = pointer.x - this.pointerStart.x;
        const dy = pointer.y - this.pointerStart.y;
        //Koppintás felfelé
        if (Math.hypot(dx, dy) <= 12) {
          const toTargetX = pointer.x - this.player.x;
          const toTargetY = pointer.y - this.player.y;
          const len = Math.hypot(toTargetX, toTargetY) || 1;
          this.swipeDirection = { x: toTargetX / len, y: toTargetY / len };
        }
      }
      this.isPointerDown = false;
      this.pointerStart = null;
    });
  }

  handlePlayerMovement() {
    const accel = 950;
    let vx = 0;
    let vy = 0;

    if (this.cursors.left.isDown || this.wasd.left.isDown) vx -= 1;
    if (this.cursors.right.isDown || this.wasd.right.isDown) vx += 1;
    if (this.cursors.up.isDown || this.wasd.up.isDown) vy -= 1;
    if (this.cursors.down.isDown || this.wasd.down.isDown) vy += 1;

    if (vx !== 0 || vy !== 0) {
      // Billentyűzetes irányítás 
      this.swipeDirection = { x: 0, y: 0 };
      const len = Math.hypot(vx, vy);
      this.player.setAcceleration((vx / len) * accel, (vy / len) * accel);
    } else if (this.swipeDirection.x !== 0 || this.swipeDirection.y !== 0) {
      this.player.setAcceleration(
        this.swipeDirection.x * accel,
        this.swipeDirection.y * accel
      );
    } else {
      this.player.setAcceleration(0, 0);
    }
  }

  //screen wrapping
  wrapEntity(entity) {
    const w = this.scale.width;
    const h = this.scale.height;
    if (entity.x < 0) entity.x = w;
    else if (entity.x > w) entity.x = 0;

    if (entity.y < 0) entity.y = h;
    else if (entity.y > h) entity.y = 0;
  }

  //Interakciók, szabályok
  collectGem(player, gem) {
    if (!gem.active) return;
    gem.disableBody(true, false);

    //Részecske
    this.particles.explode(16, gem.x, gem.y);

    //Hangeffekt
    this.playSfx('pickup');

    //Animáció tárgyhoz
    this.tweens.add({
      targets: gem,
      scale: 2.2,
      alpha: 0,
      duration: 220,
      ease: 'Back.easeIn',
      onComplete: () => {
        gem.destroy();
        if (this.gems.countActive(true) === 0 && !this.portalUnlocked) {
          this.unlockPortal();
        }
      }
    });

    this.score += 100 * this.level;
    this.collectedTotal += 1;
    this.updateHUD();
  }

  unlockPortal() {
    this.portalUnlocked = true;
    this.playSfx('portal');
    this.showBanner('PORTÁL AKTIVÁLVA! LÉPJ BE!');

    // 7. Tween a portál felnyitásához
    this.tweens.add({
      targets: this.portal,
      alpha: 1,
      scale: 1.25,
      duration: 500,
      ease: 'Elastic.easeOut'
    });
  }

  enterPortal() {
    if (!this.portalUnlocked || this.isTransitioning) return;
    this.isTransitioning = true;
    this.player.setVelocity(0, 0);
    this.player.setAcceleration(0, 0);

    this.playSfx('portal');
    this.particles.explode(30, this.portal.x, this.portal.y);

    const nextLevel = this.level + 1;
    const saved = GameStorage.save({
      level: nextLevel,
      score: this.score,
      collectedTotal: this.collectedTotal
    });
    this.highScore = saved ? saved.highScore : this.score;

    //Színváltás
    this.tweens.add({
      targets: this.player,
      scale: 0,
      angle: 360,
      duration: 550,
      ease: 'Power2',
      onComplete: () => {
        this.scene.restart({
          level: nextLevel,
          score: this.score,
          lives: this.lives,
          collectedTotal: this.collectedTotal
        });
      }
    });
  }

  hitEnemy(player, enemy) {
    if (this.isInvulnerable || this.isTransitioning) return;

    this.isInvulnerable = true;
    this.lives -= 1;
    this.playSfx('hit');
    this.particles.explode(24, player.x, player.y);
    this.cameras.main.shake(200, 0.012);
    this.updateHUD();

    if (this.lives <= 0) {
      this.isTransitioning = true;
      GameStorage.save({
        level: 1,
        score: this.score,
        collectedTotal: this.collectedTotal
      });
      this.showBanner('GAME OVER! ÚJRAINDÍTÁS...', () => {
        const fresh = GameStorage.resetProgress();
        this.scene.restart({
          level: 1,
          score: 0,
          lives: 3,
          collectedTotal: fresh.collectedTotal
        });
      });
      return;
    }

    // Villogás
    this.tweens.add({
      targets: this.player,
      alpha: { from: 0.2, to: 1 },
      duration: 120,
      repeat: 8,
      onComplete: () => {
        this.player.setAlpha(1);
        this.isInvulnerable = false;
      }
    });
  }

  // Hangeffektek
  playSfx(type) {
    const extKey = `${type}_ext`;
    if (this.cache.audio.exists(extKey)) {
      this.sound.play(extKey, { volume: 0.5 });
      return;
    }

    //Hangfájl
    const ctx = this.sound.context;
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (type === 'pickup') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(1040, now + 0.12);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (type === 'hit') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.25);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now);
      osc.stop(now + 0.26);
    } else if (type === 'portal') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  //Dinamikus HUD
  createHUD() {
    const saved = GameStorage.load();
    this.highScore = Math.max(saved.highScore, this.score);

    const hudStyle = {
      fontFamily: 'Consolas, monospace',
      fontSize: '18px',
      color: '#e0f7fa',
      backgroundColor: 'rgba(9, 11, 16, 0.78)',
      padding: { x: 10, y: 6 }
    };

    this.scoreText = this.add
      .text(14, 12, '', hudStyle)
      .setDepth(100)
      .setScrollFactor(0);

    this.levelText = this.add
      .text(400, 12, '', { ...hudStyle, color: '#00f0ff' })
      .setOrigin(0.5, 0)
      .setDepth(100)
      .setScrollFactor(0);

    this.livesText = this.add
      .text(786, 12, '', { ...hudStyle, color: '#ff5252' })
      .setOrigin(1, 0)
      .setDepth(100)
      .setScrollFactor(0);

    // Újrakezdés gomb
    this.resetBtn = this.add
      .text(786, 588, '[ ÚJ JÁTÉK (R) ]', {
        fontFamily: 'Consolas, monospace',
        fontSize: '14px',
        color: '#80deea',
        backgroundColor: 'rgba(9, 11, 16, 0.85)',
        padding: { x: 8, y: 5 }
      })
      .setOrigin(1, 1)
      .setDepth(100)
      .setInteractive({ useHandCursor: true });

    this.resetBtn.on('pointerdown', (pointer, lx, ly, event) => {
      event.stopPropagation();
      const fresh = GameStorage.resetProgress();
      this.scene.restart({
        level: 1,
        score: 0,
        lives: 3,
        collectedTotal: fresh.collectedTotal
      });
    });

    this.updateHUD();
  }

  updateHUD() {
    this.highScore = Math.max(this.highScore || 0, this.score);
    this.scoreText.setText(`PONT: ${this.score}  |  REKORD: ${this.highScore}`);
    this.levelText.setText(`SZINT ${this.level}`);
    this.livesText.setText(`ÉLET: ${'♥ '.repeat(Math.max(0, this.lives)).trim()}`);
  }

  showBanner(message, onCompleteCallback) {
    const banner = this.add
      .text(400, 300, message, {
        fontFamily: 'Consolas, monospace',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 20, 40, 0.9)',
        stroke: '#00f0ff',
        strokeThickness: 2,
        padding: { x: 18, y: 12 }
      })
      .setOrigin(0.5)
      .setDepth(120)
      .setAlpha(0)
      .setScale(0.7);

    this.tweens.add({
      targets: banner,
      alpha: 1,
      scale: 1,
      duration: 280,
      ease: 'Back.easeOut',
      yoyo: true,
      hold: 950,
      onComplete: () => {
        banner.destroy();
        if (onCompleteCallback) onCompleteCallback();
      }
    });
  }
}
