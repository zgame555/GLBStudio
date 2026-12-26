extends Node3D
## Godot 4.3+ Character Preview Script for GLB Parts Studio exports.
## Drop your exported `*_Godot.glb` as a child of this scene (or set `character_scene`)
## and press keys 1-4 (or Space) to cycle animations (Idle / Walk / Run / Slash).

@export var character_scene: PackedScene
@export var crossfade_seconds: float = 0.2

var _player: AnimationPlayer
var _clips: PackedStringArray = []
var _index: int = 0

func _ready() -> void:
	if character_scene:
		var inst := character_scene.instantiate()
		add_child(inst)
	_player = _find_animation_player(self)
	if _player:
		for anim_name in _player.get_animation_list():
			if anim_name != "RESET":
				_clips.append(anim_name)
		if _clips.size() > 0:
			_play_clip(0)
			print("GLBStudio Godot Preview loaded clips: ", _clips)

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey) or not event.pressed or _clips.is_empty():
		return
	if event.keycode == KEY_SPACE:
		_play_clip((_index + 1) % _clips.size())
	elif event.keycode >= KEY_1 and event.keycode <= KEY_9:
		var idx := event.keycode - KEY_1
		if idx < _clips.size():
			_play_clip(idx)

func _play_clip(idx: int) -> void:
	_index = idx
	var clip_name := _clips[_index]
	var anim := _player.get_animation(clip_name)
	if anim:
		anim.loop_mode = Animation.LOOP_LINEAR
	_player.play(clip_name, crossfade_seconds)
	print("Playing clip [%d]: %s" % [_index + 1, clip_name])

func _find_animation_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found := _find_animation_player(child)
		if found:
			return found
	return null
