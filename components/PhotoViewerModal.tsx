import { StyleSheet, Text, View } from 'react-native';
import ImageView from 'react-native-image-viewing';

import { TourAttachment } from '../types/tour';
import { ensureImageUri } from '../utils/tour-media';

type Props = {
  photos: TourAttachment[];
  index: number;
  visible: boolean;
  onClose: () => void;
};

export function PhotoViewerModal({ photos, index, visible, onClose }: Props) {
  if (!photos.length) return null;

  const images = photos.map((photo) => ({ uri: ensureImageUri(photo.uri) }));

  return (
    <ImageView
      images={images}
      imageIndex={index}
      visible={visible}
      onRequestClose={onClose}
      swipeToCloseEnabled
      doubleTapToZoomEnabled
      presentationStyle="overFullScreen"
      backgroundColor="#000"
      FooterComponent={({ imageIndex }) =>
        photos.length > 1 ? (
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              {imageIndex + 1} / {photos.length}
            </Text>
          </View>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: {
    alignItems: 'center',
    paddingBottom: 36,
    paddingTop: 8,
  },
  footerText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    opacity: 0.85,
  },
});
