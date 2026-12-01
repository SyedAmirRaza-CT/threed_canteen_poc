import 'menu_pieces.dart';
import 'showcase_pieces.dart';

/// Every display on the counters: the hand-made ones, then the generated menu.
final allShowcasePieces = <ShowcasePiece>[...showcasePieces, ...menuPieces];

/// Width and half height of every display model.
final allShowcaseDims = <String, (double, double)>{
  ...showcaseDims,
  ...menuShowcaseDims,
};

/// Every GLB name used by a display (besides the scene models).
final allShowcaseModels = <String>{for (final p in allShowcasePieces) p.model};
